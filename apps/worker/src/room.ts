import { DurableObject } from "cloudflare:workers";
import {
  RaceSession,
  roomProtocolVersion,
  clientMessageSchema,
  commandRateLimit,
  countdownMs,
  defaultDriverStyle,
  defaultKartPaint,
  grandPrixDone,
  grandPrixNextTrack,
  grandPrixTable,
  kartCup,
  roomSettingsSchema,
  defaultRoomSettings,
  emoteRateLimit,
  kartTickMs,
  maxClientMessageBytes,
  maxRoomPlayers,
  playlistTrack,
  publicRoomTtlMs,
  raceResults,
  roomCodeSchema,
  takeToken,
  uniqueNickname,
  type ClientMessage,
  type DriverStyle,
  type GrandPrixState,
  type KartEmote,
  type KartPhrase,
  type KartBody,
  type KartPaint,
  type KartRace,
  type PublicRoom,
  type RateBucket,
  type RateLimit,
  type RaceResult,
  type RoomPhase,
  type RoomSettings,
  type RoomView,
  type ServerMessage,
} from "@kart-party/game";

/** Controls arrive about ten times a second per racer; allow bursts on reconnect. */
const inputRateLimit: RateLimit = { capacity: 40, refillPerSecond: 25 };
/** A room with nobody connected is wiped after this long. */
export const idleRoomMs = 6 * 60 * 60 * 1000;
/** Save the running race this often; finishes, items and recoveries save at once. */
const checkpointEveryTicks = 10;
const listingRenewMs = publicRoomTtlMs / 3;
export const seatReservationMs = 45_000;
/** Sockets per room, including reconnects and not-yet-joined visitors (#6). */
export const maxRoomSockets = maxRoomPlayers * 3;

function newRaceMetrics() {
  return {
    ticks: 0,
    worstAlarmLagMs: 0,
    frames: 0,
    frameBytes: 0,
    checkpoints: 0,
  };
}
const utf8 = new TextEncoder();

type Meta = {
  code: string;
  createdAt: number;
  lastActiveAt: number;
  phase: RoomPhase;
  settings: RoomSettings;
  hostId: string | null;
  goAt?: number;
  raceId?: string;
  raceCount: number;
  setupVersion?: number;
  results?: RaceResult[];
  /** The Grand Prix in progress or just finished, when the room is in that mode. */
  grandPrix?: GrandPrixState;
  /** Only racers already on the roster may come back in. Absent on older rooms. */
  locked?: boolean;
  /** Shown on the public quick-play list. */
  listed?: boolean;
};
type StoredPlayer = {
  playerId: string;
  name: string;
  tokenHash: string;
  driver: DriverStyle;
  /** Absent on racers saved before kart paint existed. */
  paint?: KartPaint;
  body?: KartBody;
  wins: number;
  joinedAt: number;
  /** Ready for the next race; cleared when a race starts. */
  ready?: boolean;
  disconnectedAt?: number;
};
type Attachment = { playerId?: string };

const randomId = (bytes: number) => {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...data))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * One online room. It owns the roster, the host, the phase and the race.
 * Browsers send intents over one WebSocket; the room answers with room views,
 * per-racer race views and acknowledgements. State that matters is written to
 * this object's SQLite-backed storage before any acknowledgement; queued
 * steering and rate buckets live in memory only.
 */
export class KartRoom extends DurableObject<Env> {
  private meta: Meta | undefined;
  private players = new Map<string, StoredPlayer>();
  private session: RaceSession | undefined;
  private buckets = new Map<string, RateBucket>();
  private ticks = 0;
  private raceMetrics?: ReturnType<typeof newRaceMetrics>;
  private nextTickAt: number | null = null;
  private emotes = 0;
  /** The last summary sent to the public list, so an unchanged room stays quiet. */
  private listing: string | undefined;
  private listingRenewAt = Infinity;
  private listingRecheckAt = Infinity;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => this.load());
  }

  private async load() {
    const kv = this.ctx.storage.kv;
    this.meta = kv.get<Meta>("meta");
    // Rooms saved before CPU levels and item modes keep working.
    if (this.meta) {
      const settings = this.meta.settings as Omit<Partial<RoomSettings>, "items"> & {
        items?: RoomSettings["items"] | boolean;
      };
      const upgraded = roomSettingsSchema.safeParse({
        ...defaultRoomSettings,
        ...settings,
        items:
          settings.items === true
            ? "all"
            : settings.items === false
              ? "off"
              : settings.items,
      });
      this.meta.settings = upgraded.success
        ? upgraded.data
        : { ...defaultRoomSettings };
    }
    this.players = new Map(
      (kv.get<StoredPlayer[]>("players") ?? []).map((player) => [
        player.playerId,
        player,
      ]),
    );
    const stored = kv.get<KartRace & { timingMode?: string }>("race");
    // A race saved by an older build could be device-timed. That path is
    // removed, so such a race never resumes: the room returns to its lobby
    // below and old clients must reload. Rooms idle for six hours are wiped
    // anyway, so this only catches a race saved moments before the update.
    const race = stored?.timingMode === "device-v1" ? undefined : stored;
    this.session = race ? RaceSession.restore(race) : undefined;
    const meta = this.meta;
    if (!meta) return;
    if (stored && !race && meta.phase !== "lobby") {
      meta.phase = "lobby";
      meta.goAt = undefined;
      meta.raceId = undefined;
      this.ctx.storage.transactionSync(() => {
        this.saveRace();
        this.saveMeta();
      });
      await this.scheduleBetweenRaces(Date.now());
      return;
    }
    if (meta.phase !== "countdown" && meta.phase !== "racing") {
      if ((await this.ctx.storage.getAlarm()) === null) {
        const now = Date.now();
        this.syncListing(now);
        await this.scheduleBetweenRaces(now);
      }
      return;
    }
    if (!race || race.raceId !== meta.raceId || meta.goAt === undefined) {
      // A room saved between old, separate writes can still return to its lobby.
      meta.phase = "lobby";
      meta.goAt = undefined;
      meta.raceId = undefined;
      this.session = undefined;
      this.ctx.storage.transactionSync(() => {
        this.saveRace();
        this.saveMeta();
      });
      await this.scheduleBetweenRaces(Date.now());
      return;
    }
    if ((await this.ctx.storage.getAlarm()) === null)
      await this.ctx.storage.setAlarm(Math.max(Date.now(), meta.goAt));
    if (this.env.APP_ENV === "production") this.raceMetrics = newRaceMetrics();
  }

  private saveMeta() {
    this.ctx.storage.kv.put("meta", this.meta);
  }
  private savePlayers() {
    this.ctx.storage.kv.put("players", [...this.players.values()]);
  }
  private saveRace() {
    if (this.session) {
      this.ctx.storage.kv.put("race", this.session.race);
      if (this.raceMetrics) this.raceMetrics.checkpoints++;
    } else this.ctx.storage.kv.delete("race");
  }

  /** RPC from the Worker: claim this room for a new code. False if it is taken. */
  async create(code: string, now: number, listed = false): Promise<boolean> {
    if (this.meta) return false;
    this.meta = {
      code: roomCodeSchema.parse(code),
      createdAt: now,
      lastActiveAt: now,
      phase: "lobby",
      settings: { ...defaultRoomSettings },
      hostId: null,
      raceCount: 0,
      listed,
    };
    this.saveMeta();
    // A room nobody joins disappears on its own.
    await this.ctx.storage.setAlarm(now + idleRoomMs);
    return true;
  }

  /** RPC from the Worker: is there a joinable room behind this code? */
  async describe() {
    if (!this.meta) return { exists: false, players: 0 };
    const connected = this.connectedIds();
    return {
      exists: true,
      players: connected.size,
      phase: this.meta.phase,
      locked: Boolean(this.meta.locked),
      openSeats: this.meta.locked ? 0 : this.availableSeats(connected, Date.now()),
    };
  }

  async fetch(request: Request): Promise<Response> {
    if (!this.meta) return new Response("Room not found", { status: 404 });
    if (request.headers.get("Upgrade") !== "websocket")
      return new Response("Expected a WebSocket", { status: 426 });
    if (this.ctx.getWebSockets().length >= maxRoomSockets)
      return new Response("This room is full.", { status: 429 });
    const pair = new WebSocketPair();
    const version = new URL(request.url).searchParams.get("version") ?? "1";
    if (version !== String(roomProtocolVersion)) {
      pair[1].accept();
      pair[1].close(4007, "Game version changed");
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({} satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---- socket plumbing -------------------------------------------------

  private send(ws: WebSocket, message: ServerMessage) {
    try {
      const payload = JSON.stringify(message);
      ws.send(payload);
      if (this.raceMetrics && message.type === "race") {
        this.raceMetrics.frames++;
        this.raceMetrics.frameBytes += utf8.encode(payload).byteLength;
      }
    } catch {
      // A closing socket cannot be written; its close handler tidies up.
    }
  }
  private attachment(ws: WebSocket): Attachment {
    return (ws.deserializeAttachment() as Attachment | null) ?? {};
  }
  private sockets(): { ws: WebSocket; playerId?: string }[] {
    return this.ctx
      .getWebSockets()
      .map((ws) => ({ ws, playerId: this.attachment(ws).playerId }));
  }
  private connectedIds(): Set<string> {
    return new Set(this.sockets().flatMap((s) => (s.playerId ? [s.playerId] : [])));
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const now = Date.now();
    const size = typeof raw === "string" ? raw.length : raw.byteLength;
    if (size > maxClientMessageBytes) {
      this.send(ws, {
        type: "error",
        code: "bad-request",
        message: "Message too large.",
      });
      return;
    }
    let message: ClientMessage;
    try {
      const parsed = clientMessageSchema.safeParse(
        JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)),
      );
      if (!parsed.success) throw new Error("invalid");
      message = parsed.data;
    } catch {
      this.send(ws, {
        type: "error",
        code: "bad-request",
        message: "Unrecognised message.",
      });
      return;
    }
    const { playerId } = this.attachment(ws);
    const limit =
      message.type === "input"
        ? inputRateLimit
        : message.type === "emote" || message.type === "phrase"
          ? emoteRateLimit
          : commandRateLimit;
    const bucket =
      message.type === "input"
        ? "i"
        : message.type === "emote" || message.type === "phrase"
          ? "e"
          : "c";
    const key = `${bucket}:${playerId ?? "anon"}:${message.type === "hello" ? "hello" : ""}`;
    const taken = takeToken(this.buckets.get(key), limit, now);
    if (this.buckets.size > 200) this.buckets.clear();
    this.buckets.set(key, taken.bucket);
    if (!taken.allowed) {
      if (
        message.type !== "input" &&
        message.type !== "emote" &&
        message.type !== "phrase"
      )
        this.send(ws, {
          type: "error",
          code: "rate-limited",
          message: "Slow down a little.",
        });
      return;
    }
    if (message.type === "ping") {
      this.send(ws, { type: "pong", t: message.t, serverNow: now });
      return;
    }
    if (message.type === "hello") {
      await this.hello(ws, message, now);
      return;
    }
    if (!playerId || !this.players.has(playerId)) {
      this.send(ws, {
        type: "error",
        code: "bad-request",
        message: "Say hello first.",
      });
      return;
    }
    this.meta!.lastActiveAt = now;
    switch (message.type) {
      case "input": {
        if (
          this.meta!.phase === "racing" &&
          this.session &&
          this.meta!.goAt !== undefined
        )
          this.session.input(playerId, message.input, now - this.meta!.goAt);
        return;
      }
      case "settings":
        return this.ack(
          ws,
          message.requestId,
          this.changeSettings(playerId, message.settings),
        );
      case "driver":
        return this.ack(
          ws,
          message.requestId,
          this.changeDriver(playerId, message.style, message.paint, message.body),
        );
      case "start":
        return this.ack(
          ws,
          message.requestId,
          await this.start(playerId, now, message.setupVersion),
        );
      case "ready":
        return this.ack(
          ws,
          message.requestId,
          this.setReady(playerId, message.ready, message.setupVersion),
        );
      case "access":
        return this.ack(
          ws,
          message.requestId,
          this.changeAccess(playerId, message.locked, message.listed, now),
        );
      case "kick":
        return this.ack(
          ws,
          message.requestId,
          this.kick(playerId, message.playerId, now),
        );
      case "host":
        return this.ack(
          ws,
          message.requestId,
          this.transferHost(playerId, message.playerId),
        );
      case "emote":
        this.emote(playerId, message.emote);
        return;
      case "phrase":
        this.phrase(playerId, message.phrase);
        return;
      case "report":
        return this.ack(
          ws,
          message.requestId,
          this.report(playerId, message.playerId, now),
        );
      case "lobby":
        return this.ack(ws, message.requestId, this.backToLobby(playerId));
      case "end-cup":
        return this.ack(ws, message.requestId, this.endCup(playerId));
      case "retire":
        return this.ack(
          ws,
          message.requestId,
          this.meta!.phase === "results" && this.session
            ? this.session.retire(playerId, message.raceId, this.session.race.elapsedMs)
            : this.raceAction(now, (session, elapsed) =>
                session.retire(playerId, message.raceId, elapsed),
              ),
        );
      case "item":
        return this.ack(
          ws,
          message.requestId,
          this.raceAction(now, (session, elapsed) =>
            session.useItem(playerId, message.raceId, elapsed),
          ),
        );
      case "recover":
        return this.ack(
          ws,
          message.requestId,
          this.raceAction(now, (session, elapsed) =>
            session.recover(playerId, message.raceId, elapsed),
          ),
        );
    }
  }

  private ack(
    ws: WebSocket,
    requestId: string,
    result: { ok: boolean; message?: string },
  ) {
    this.send(ws, {
      type: "ack",
      requestId,
      ok: result.ok,
      ...(result.ok ? {} : { message: result.message }),
    });
  }

  async webSocketClose(ws: WebSocket) {
    await this.dropped(ws);
  }
  async webSocketError(ws: WebSocket) {
    await this.dropped(ws);
  }

  private async dropped(ws: WebSocket) {
    const { playerId } = this.attachment(ws);
    ws.serializeAttachment({});
    if (!this.meta || !playerId) return;
    const stillHere = this.sockets().some(
      (s) => s.ws !== ws && s.playerId === playerId,
    );
    if (stillHere) return;
    const player = this.players.get(playerId);
    const now = Date.now();
    if (player) {
      player.disconnectedAt = now;
      player.ready = false;
      this.savePlayers();
    }
    if (this.session && !this.session.race.ended) {
      this.session.setDisconnected(playerId, true);
      this.saveRace();
    }
    this.meta.lastActiveAt = now;
    if (this.meta.hostId === playerId) {
      const next = [...this.players.values()].find(
        (player) =>
          player.playerId !== playerId && this.connectedIds().has(player.playerId),
      );
      if (next) {
        this.meta.hostId = next.playerId;
      }
    }
    this.saveMeta();
    this.broadcastRoom();
    this.syncListing(now);
    await this.scheduleBetweenRaces(now);
  }

  // ---- intents ----------------------------------------------------------

  private async hello(
    ws: WebSocket,
    message: Extract<ClientMessage, { type: "hello" }>,
    now: number,
  ) {
    if (this.attachment(ws).playerId) return;
    const suppliedHash = message.token ? await hashToken(message.token) : undefined;
    const findReturningPlayer = () =>
      suppliedHash
        ? [...this.players.values()].find((p) => p.tokenHash === suppliedHash)
        : undefined;
    let player = findReturningPlayer();
    let issuedToken = message.token;
    let tokenHash: string | undefined;
    if (!player) {
      issuedToken = randomId(32);
      tokenHash = await hashToken(issuedToken);
      // Other guests may have completed their join while hashing.
      player = findReturningPlayer();
    }
    const meta = this.meta;
    if (!meta || ws.readyState !== WebSocket.OPEN || this.attachment(ws).playerId)
      return;
    const connected = this.connectedIds();
    if (player) {
      issuedToken = message.token;
      player.name = uniqueNickname(
        message.name,
        [...this.players.values()]
          .filter((other) => other.playerId !== player!.playerId)
          .map((other) => other.name),
      );
      if (message.driver) player.driver = message.driver;
      if (message.paint) player.paint = message.paint;
      if (message.body) player.body = message.body;
      delete player.disconnectedAt;
      if (this.session && !this.session.race.ended) {
        this.session.setDisconnected(player.playerId, false);
        this.saveRace();
      }
      for (const other of this.sockets()) {
        if (other.ws === ws || other.playerId !== player.playerId) continue;
        other.ws.serializeAttachment({} satisfies Attachment);
        other.ws.close(4006, "Seat resumed elsewhere");
        this.releaseControls(player.playerId);
      }
    } else {
      if (meta.locked) {
        this.send(ws, {
          type: "error",
          code: "locked",
          message: "The host has locked this room.",
        });
        ws.close(4005, "Room locked");
        return;
      }
      if (this.players.size >= maxRoomPlayers) {
        const gone = [...this.players.values()].find(
          (p) => !connected.has(p.playerId) && this.reservationEnd(p) <= now,
        );
        if (!gone) {
          this.send(ws, { type: "error", code: "full", message: "This room is full." });
          ws.close(4000, "Room full");
          return;
        }
        this.players.delete(gone.playerId);
      }
      player = {
        playerId: `p-${randomId(12)}`,
        name: uniqueNickname(
          message.name,
          [...this.players.values()].map((other) => other.name),
        ),
        tokenHash: tokenHash!,
        driver: message.driver ?? defaultDriverStyle(this.players.size),
        paint: message.paint ?? defaultKartPaint(this.players.size),
        ...(message.body ? { body: message.body } : {}),
        wins: 0,
        joinedAt: now,
      };
      this.players.set(player.playerId, player);
    }
    if (!meta.hostId || !connected.has(meta.hostId)) meta.hostId = player.playerId;
    meta.lastActiveAt = now;
    this.savePlayers();
    this.saveMeta();
    ws.serializeAttachment({ playerId: player.playerId } satisfies Attachment);
    this.send(ws, {
      type: "welcome",
      playerId: player.playerId,
      token: issuedToken!,
      protocolVersion: roomProtocolVersion,
    });
    this.broadcastRoom();
    if (this.session && meta.phase !== "lobby") {
      // A racer coming back gets their own view; a late joiner watches.
      const racing = this.session.race.drivers.some(
        (driver) => driver.playerId === player.playerId,
      );
      this.send(ws, {
        type: "race",
        race: this.session.view(racing ? player.playerId : null),
        serverNow: now,
      });
    }
    this.syncListing(now);
    await this.scheduleBetweenRaces(now);
  }

  private requireHost(playerId: string): { ok: false; message: string } | undefined {
    return this.meta!.hostId === playerId
      ? undefined
      : { ok: false, message: "Only the host can do that." };
  }

  private changeSettings(playerId: string, settings: RoomSettings) {
    const refusal = this.requireHost(playerId);
    if (refusal) return refusal;
    if (this.meta!.phase !== "lobby" && this.meta!.phase !== "results")
      return { ok: false as const, message: "Change the race between races." };
    const meta = this.meta!;
    const changed = (Object.keys(settings) as (keyof RoomSettings)[]).some(
      (key) => settings[key] !== meta.settings[key],
    );
    if (!changed) return { ok: true as const };
    if (meta.grandPrix && !grandPrixDone(meta.grandPrix))
      return { ok: false as const, message: "End the cup before changing its rules." };
    if (settings.mode !== meta.settings.mode || settings.cupId !== meta.settings.cupId)
      meta.grandPrix = undefined;
    meta.settings = settings;
    this.clearReadiness();
    this.saveMeta();
    this.savePlayers();
    this.broadcastRoom();
    this.syncListing(Date.now());
    return { ok: true as const };
  }

  private endCup(playerId: string) {
    const refusal = this.requireHost(playerId);
    if (refusal) return refusal;
    const meta = this.meta!;
    if (meta.phase !== "lobby" && meta.phase !== "results")
      return { ok: false as const, message: "End the cup between races." };
    if (!meta.grandPrix || grandPrixDone(meta.grandPrix))
      return { ok: false as const, message: "There is no cup in progress." };
    meta.grandPrix = undefined;
    this.clearReadiness();
    this.saveMeta();
    this.savePlayers();
    this.broadcastRoom();
    this.syncListing(Date.now());
    return { ok: true as const };
  }

  private clearReadiness() {
    this.meta!.setupVersion = (this.meta!.setupVersion ?? 0) + 1;
    for (const player of this.players.values()) player.ready = false;
  }

  private setReady(playerId: string, ready: boolean, setupVersion?: number) {
    const phase = this.meta!.phase;
    if (phase !== "lobby" && phase !== "results")
      return { ok: false as const, message: "Get ready between races." };
    if (setupVersion !== undefined && setupVersion !== (this.meta!.setupVersion ?? 0))
      return {
        ok: false as const,
        message: "The race setup changed. Check it and get ready again.",
      };
    this.players.get(playerId)!.ready = ready;
    this.savePlayers();
    this.broadcastRoom();
    return { ok: true as const };
  }

  private changeAccess(
    playerId: string,
    locked: boolean,
    listed: boolean,
    now: number,
  ) {
    const refusal = this.requireHost(playerId);
    if (refusal) return refusal;
    const meta = this.meta!;
    const wasListed = Boolean(meta.listed);
    meta.locked = locked;
    meta.listed = listed;
    this.saveMeta();
    this.broadcastRoom();
    this.syncListing(now, wasListed);
    void this.scheduleBetweenRaces(now);
    return { ok: true as const };
  }

  /**
   * Takes a racer off the roster and records a retirement for an active kart.
   * They may join again as someone new while the room is unlocked.
   */
  private kick(playerId: string, targetId: string, now: number) {
    const refusal = this.requireHost(playerId);
    if (refusal) return refusal;
    if (targetId === playerId)
      return { ok: false as const, message: "You cannot remove yourself." };
    if (!this.players.delete(targetId))
      return { ok: false as const, message: "That racer has already left." };
    const meta = this.meta!;
    if (
      this.session &&
      meta.goAt !== undefined &&
      (meta.phase === "racing" || meta.phase === "countdown")
    ) {
      const retired = this.session.retire(
        targetId,
        this.session.race.raceId,
        Math.max(0, now - meta.goAt),
        "removed",
      );
      if (retired.ok) this.saveRace();
    }
    this.savePlayers();
    for (const { ws, playerId: id } of this.sockets()) {
      if (id !== targetId) continue;
      ws.serializeAttachment({} satisfies Attachment);
      this.send(ws, {
        type: "error",
        code: "kicked",
        message: "The host removed you from this room.",
      });
      ws.close(4003, "Removed by the host");
    }
    if (meta.phase === "racing" && this.session?.race.ended) this.settle(now);
    else if (this.session) this.broadcastRace(now);
    this.broadcastRoom();
    this.syncListing(now);
    void this.scheduleBetweenRaces(now);
    return { ok: true as const };
  }

  private transferHost(playerId: string, targetId: string) {
    const refusal = this.requireHost(playerId);
    if (refusal) return refusal;
    if (!this.players.has(targetId) || !this.connectedIds().has(targetId))
      return { ok: false as const, message: "That racer is not here right now." };
    this.meta!.hostId = targetId;
    this.saveMeta();
    this.broadcastRoom();
    return { ok: true as const };
  }

  /** Reactions are passed straight on and never stored. */
  private emote(playerId: string, emote: KartEmote) {
    const id = this.emotes++;
    for (const socket of this.sockets())
      if (socket.playerId) this.send(socket.ws, { type: "emote", id, playerId, emote });
  }

  /** Preset phrases (#103): fixed vocabulary, passed on like emotes. */
  private phrase(playerId: string, phrase: KartPhrase) {
    const id = this.emotes++;
    for (const socket of this.sockets())
      if (socket.playerId)
        this.send(socket.ws, { type: "phrase", id, playerId, phrase });
  }

  /**
   * A report (#103) stores a minimal, anonymous note — room code, time and
   * the reported player id, never who reported — short-term in the room
   * itself, so it disappears with the room's idle wipe. Deduplication is
   * in memory only, for the same reason.
   */
  private reportedBy = new Set<string>();
  private report(reporterId: string, playerId: string, now: number) {
    if (playerId === reporterId)
      return { ok: false as const, message: "You cannot report yourself." };
    if (!this.players.has(playerId))
      return { ok: false as const, message: "That racer is not in this room." };
    const dedupe = `${reporterId}:${playerId}`;
    if (!this.reportedBy.has(dedupe)) {
      this.reportedBy.add(dedupe);
      type ReportNote = { code: string; at: number; playerId: string };
      const notes = (this.ctx.storage.kv.get<ReportNote[]>("reports") ?? []).filter(
        (note) => now - note.at < idleRoomMs,
      );
      notes.push({ code: this.meta!.code, at: now, playerId });
      try {
        this.ctx.storage.kv.put("reports", notes.slice(-50));
      } catch {
        // Quota: the report is dropped; the reporter's local mute still applies.
      }
    }
    return { ok: true as const };
  }

  private changeDriver(
    playerId: string,
    style: DriverStyle,
    paint?: KartPaint,
    body?: KartBody,
  ) {
    const player = this.players.get(playerId)!;
    player.driver = style;
    if (paint) player.paint = paint;
    if (body) player.body = body;
    this.savePlayers();
    this.broadcastRoom();
    return { ok: true as const };
  }

  private async start(playerId: string, now: number, setupVersion?: number) {
    const refusal = this.requireHost(playerId);
    if (refusal) return refusal;
    const meta = this.meta!;
    if (meta.phase !== "lobby" && meta.phase !== "results")
      return { ok: false as const, message: "A race is already running." };
    if (setupVersion !== undefined && setupVersion !== (meta.setupVersion ?? 0))
      return {
        ok: false as const,
        message: "The race setup changed. Check it before starting.",
      };
    const connected = this.connectedIds();
    const racers = [...this.players.values()].filter((p) => connected.has(p.playerId));
    if (racers.length === 0)
      return { ok: false as const, message: "Nobody is here to race." };
    const waiting = racers.filter((p) => p.playerId !== playerId && !p.ready).length;
    if (waiting > 0)
      return {
        ok: false as const,
        message:
          waiting === 1
            ? "Waiting for 1 racer to get ready."
            : `Waiting for ${waiting} racers to get ready.`,
      };
    this.clearReadiness();
    meta.raceCount += 1;
    meta.raceId = `${meta.code}-${meta.raceCount}-${randomId(4)}`;
    meta.goAt = now + countdownMs;
    meta.phase = "countdown";
    meta.results = undefined;
    let trackId = meta.settings.trackId;
    if (meta.settings.mode === "grandPrix") {
      if (
        !meta.grandPrix ||
        grandPrixDone(meta.grandPrix) ||
        meta.grandPrix.cupId !== meta.settings.cupId
      )
        meta.grandPrix = { cupId: meta.settings.cupId, races: [] };
      trackId = grandPrixNextTrack(meta.grandPrix)!;
    } else if (meta.settings.mode === "playlist") {
      meta.grandPrix = undefined;
      trackId = playlistTrack(meta.code, meta.raceCount);
    } else meta.grandPrix = undefined;
    this.session = RaceSession.create({
      raceId: meta.raceId,
      players: racers.map((p) => ({
        playerId: p.playerId,
        name: p.name,
        body: p.body,
      })),
      trackId,
      laps: meta.settings.laps,
      cpu: meta.settings.cpu,
      cpuLevel: meta.settings.cpuLevel,
      speedClass: meta.settings.speedClass,
      items: meta.settings.items,
      mirror: meta.settings.mirror,
      weather: meta.settings.weather,
      bumping: meta.settings.bumping,
    });
    this.ticks = 0;
    if (this.env.APP_ENV === "production") this.raceMetrics = newRaceMetrics();
    this.ctx.storage.transactionSync(() => {
      this.saveRace();
      this.saveMeta();
      this.savePlayers();
    });
    this.nextTickAt = meta.goAt;
    await this.ctx.storage.setAlarm(meta.goAt);
    this.broadcastRoom();
    this.broadcastRace(now);
    this.syncListing(now);
    return { ok: true as const };
  }

  private backToLobby(playerId: string) {
    const refusal = this.requireHost(playerId);
    if (refusal) return refusal;
    if (this.meta!.phase !== "results")
      return { ok: false as const, message: "Finish the race first." };
    this.meta!.phase = "lobby";
    this.meta!.goAt = undefined;
    this.session = undefined;
    this.ctx.storage.transactionSync(() => {
      this.saveRace();
      this.saveMeta();
    });
    this.broadcastRoom();
    const now = Date.now();
    this.syncListing(now);
    void this.scheduleBetweenRaces(now);
    return { ok: true as const };
  }

  private raceAction(
    now: number,
    act: (
      session: RaceSession,
      elapsedMs: number,
    ) => { ok: true } | { ok: false; message: string },
  ) {
    const meta = this.meta!;
    if (meta.phase !== "racing" || !this.session || meta.goAt === undefined)
      return { ok: false as const, message: "The race is not running." };
    const finishedBefore = this.session.race.drivers.filter(
      (driver) => driver.status === "FINISHED",
    ).length;
    const result = act(this.session, now - meta.goAt);
    if (this.session.race.ended) this.settle(now);
    else if (
      result.ok ||
      this.session.race.drivers.filter((driver) => driver.status === "FINISHED")
        .length !== finishedBefore
    ) {
      // Persist before the acknowledgement leaves this object.
      this.saveRace();
      this.broadcastRace(now);
    }
    return result;
  }

  // ---- clock ---------------------------------------------------------------

  async alarm() {
    const now = Date.now();
    const meta = this.meta;
    if (!meta) return;
    if (meta.phase === "countdown" && meta.goAt !== undefined && now >= meta.goAt) {
      meta.phase = "racing";
      this.saveMeta();
      this.broadcastRoom();
      this.syncListing(now);
    }
    if (
      now >= Math.min(this.listingRenewAt, this.listingRecheckAt) ||
      this.listing === undefined
    )
      this.syncListing(now);
    if (meta.phase === "racing" && this.session && meta.goAt !== undefined) {
      const finishedBefore = this.session.race.drivers.filter(
        (driver) => driver.status === "FINISHED",
      ).length;
      const race = this.session.tick(now - meta.goAt);
      if (this.raceMetrics) {
        this.raceMetrics.ticks++;
        this.raceMetrics.worstAlarmLagMs = Math.max(
          this.raceMetrics.worstAlarmLagMs,
          now - (this.nextTickAt ?? meta.goAt),
        );
      }
      this.ticks += 1;
      if (race.ended) {
        this.settle(now);
      } else {
        if (
          this.ticks % checkpointEveryTicks === 0 ||
          race.drivers.filter((driver) => driver.status === "FINISHED").length !==
            finishedBefore
        )
          this.saveRace();
        this.broadcastRace(now);
        const due = this.nextTickAt ?? now;
        const onBeat = due + kartTickMs;
        this.nextTickAt = onBeat - now >= kartTickMs / 2 ? onBeat : now + kartTickMs;
        await this.ctx.storage.setAlarm(this.nextTickAt);
        return;
      }
    }
    if (meta.phase === "countdown" && meta.goAt !== undefined) {
      await this.ctx.storage.setAlarm(meta.goAt);
      return;
    }
    this.nextTickAt = null;
    const anyone = this.sockets().some((s) => s.playerId);
    if (!anyone && now - meta.lastActiveAt >= idleRoomMs) {
      if (meta.listed)
        await this.directory()
          .remove(meta.code, now)
          .catch(() => {});
      await this.ctx.storage.deleteAll();
      this.meta = undefined;
      this.players.clear();
      this.session = undefined;
      for (const { ws } of this.sockets()) ws.close(4004, "Room closed");
      return;
    }
    this.syncListing(now);
    await this.scheduleBetweenRaces(now);
  }

  private settle(now: number) {
    const meta = this.meta!;
    if (meta.phase !== "racing") return;
    const race = this.session!.race;
    meta.phase = "results";
    meta.results = raceResults(race);
    meta.grandPrix?.races.push(meta.results);
    const winner = meta.results.find(
      (row) => !row.cpu && row.place === 1 && row.timeMs !== null,
    );
    if (winner) {
      const player = this.players.get(winner.playerId);
      if (player) player.wins += 1;
    }
    this.nextTickAt = null;
    this.ctx.storage.transactionSync(() => {
      this.saveRace();
      this.savePlayers();
      this.saveMeta();
    });
    this.broadcastRace(now);
    this.broadcastRoom();
    if (this.raceMetrics) {
      console.info("Race settled", {
        raceId: race.raceId,
        trackId: race.trackId,
        drivers: race.drivers.length,
        elapsedMs: race.elapsedMs,
        reason: race.endReason,
        snapshotBytes: utf8.encode(JSON.stringify(race)).byteLength,
        ...this.raceMetrics,
      });
      this.raceMetrics = undefined;
    }
    this.syncListing(now);
    void this.scheduleBetweenRaces(now);
  }

  // ---- public list ----------------------------------------------------------

  private directory() {
    const namespace = this.env.ROOM_DIRECTORY;
    return namespace.get(namespace.idFromName("public"));
  }

  private releaseControls(playerId: string) {
    if (!this.session || this.session.race.ended) return;
    this.session.forget(playerId);
    this.saveRace();
  }

  private reservationEnd(player: StoredPlayer) {
    return player.disconnectedAt === undefined
      ? 0
      : player.disconnectedAt + seatReservationMs;
  }

  private availableSeats(connected: Set<string>, now: number) {
    const occupied = [...this.players.values()].filter(
      (player) => connected.has(player.playerId) || this.reservationEnd(player) > now,
    ).length;
    return maxRoomPlayers - occupied;
  }

  /** Sharing the race alarm keeps directory renewals and reservation expiry hibernation-safe. */
  private async scheduleBetweenRaces(now: number) {
    const meta = this.meta;
    if (!meta || (meta.phase !== "lobby" && meta.phase !== "results")) return;
    const reservations = [...this.players.values()]
      .map((player) => this.reservationEnd(player))
      .filter((end) => end > now);
    const expiry =
      this.connectedIds().size > 0 ? now + idleRoomMs : meta.lastActiveAt + idleRoomMs;
    await this.ctx.storage.setAlarm(
      Math.max(now, Math.min(expiry, this.listingRenewAt, ...reservations)),
    );
  }

  /**
   * Publish changes promptly and refresh an unchanged listing before it expires.
   * Directory writes run after room persistence and outside the race's critical path.
   */
  private syncListing(now: number, wasListed = false) {
    const meta = this.meta;
    if (!meta) return;
    const here = this.connectedIds();
    this.listingRecheckAt = Math.min(
      ...[...this.players.values()]
        .map((player) => this.reservationEnd(player))
        .filter((end) => end > now),
    );
    const openSeats = this.availableSeats(here, now);
    const open = meta.listed && !meta.locked && here.size > 0 && openSeats > 0;
    const summary: PublicRoom | undefined = open
      ? {
          code: meta.code,
          players: here.size,
          openSeats,
          phase: meta.phase,
          mode: meta.settings.mode,
          trackId:
            this.session?.race.trackId ??
            (meta.grandPrix ? grandPrixNextTrack(meta.grandPrix) : undefined) ??
            meta.settings.trackId,
          cupId: meta.settings.cupId,
          updatedAt: now,
        }
      : undefined;
    const key = summary ? JSON.stringify({ ...summary, updatedAt: 0 }) : "";
    // After a restart `listing` is unknown, so the first change always reports.
    if (key === this.listing && now < this.listingRenewAt) return;
    const was = this.listing;
    this.listing = key;
    this.listingRenewAt = summary ? now + listingRenewMs : Infinity;
    const call = summary
      ? this.directory().upsert(summary)
      : was === "" || (was === undefined && !meta.listed && !wasListed)
        ? undefined
        : this.directory().remove(meta.code, now);
    if (call)
      this.ctx.waitUntil(
        call.catch(() => {
          // Retry at the next scheduled turn without writing once per race tick.
          if (this.listing === key) this.listingRenewAt = now + listingRenewMs;
        }),
      );
  }

  // ---- views ---------------------------------------------------------------

  private roomView(selfId: string): RoomView {
    const meta = this.meta!;
    const connected = this.connectedIds();
    return {
      code: meta.code,
      phase: meta.phase,
      settings: meta.settings,
      hostId: meta.hostId,
      selfId,
      locked: Boolean(meta.locked),
      listed: Boolean(meta.listed),
      setupVersion: meta.setupVersion ?? 0,
      players: [...this.players.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => {
          const reservedUntil = this.reservationEnd(p);
          return {
            playerId: p.playerId,
            name: p.name,
            driver: {
              style: p.driver,
              ...(p.paint ? { paint: p.paint } : {}),
              ...(p.body ? { body: p.body } : {}),
            },
            connected: connected.has(p.playerId),
            ready: Boolean(p.ready),
            ...(reservedUntil > 0 ? { reservedUntil } : {}),
            wins: p.wins,
          };
        }),
      ...(meta.goAt !== undefined && meta.phase !== "lobby" ? { goAt: meta.goAt } : {}),
      ...(meta.raceId && meta.phase !== "lobby" ? { raceId: meta.raceId } : {}),
      ...(meta.results ? { results: meta.results } : {}),
      ...(meta.grandPrix
        ? {
            grandPrix: {
              cupId: meta.grandPrix.cupId,
              round: meta.grandPrix.races.length,
              total: kartCup(meta.grandPrix.cupId).tracks.length,
              table: grandPrixTable(meta.grandPrix.races),
            },
          }
        : {}),
    };
  }

  private broadcastRoom() {
    if (!this.meta) return;
    const now = Date.now();
    for (const { ws, playerId } of this.sockets())
      if (playerId)
        this.send(ws, { type: "room", room: this.roomView(playerId), serverNow: now });
  }

  /** One projection per racer (their own item, inputs and nearby karts); one shared for watchers. */
  private broadcastRace(now: number) {
    if (!this.session) return;
    let watcher: ReturnType<RaceSession["view"]> | undefined;
    const racing = new Set(this.session.race.drivers.map((d) => d.playerId));
    for (const { ws, playerId } of this.sockets()) {
      if (!playerId) continue;
      const race = racing.has(playerId)
        ? this.session.view(playerId)
        : (watcher ??= this.session.view(null));
      this.send(ws, { type: "race", race, serverNow: now });
    }
  }
}
