import {
  roomProtocolVersion,
  serverMessageSchema,
  type ClientMessage,
  type KartEmote,
  type KartPhrase,
  type KartInput,
  type KartRaceView,
  type RoomView,
} from "@kart-party/game";
import { lookupRoom } from "../api/rooms";
import { clientClock, noteServerTime, resetServerClock } from "./server-clock";
import { saveToken, savedToken, type Identity } from "./identity";

export type ConnectionStatus =
  | "connecting"
  | "open"
  | "reconnecting"
  | "full"
  | "closed"
  | "kicked"
  | "locked"
  | "incompatible"
  | "replaced";
export type EmoteEvent = { id: number; playerId: string; emote: KartEmote };
export type PhraseEvent = { id: number; playerId: string; phrase: KartPhrase };
export type RoomEvent =
  | { kind: "status"; status: ConnectionStatus; message?: string }
  | { kind: "welcome"; playerId: string }
  | { kind: "room"; room: RoomView }
  | { kind: "race"; race: KartRaceView }
  | { kind: "emote"; emote: EmoteEvent }
  | { kind: "phrase"; phrase: PhraseEvent };
export type Ack = { ok: boolean; message?: string; retryable?: boolean };

/** Full jitter, capped: a room's worth of phones must not reconnect in step. */
export function reconnectDelay(attempt: number, random = Math.random): number {
  const cap = Math.min(8_000, 400 * 2 ** Math.min(attempt, 5));
  return Math.floor(random() * cap);
}

/** Controls are dropped rather than queued when the socket is backed up. */
const maxBufferedBytes = 8_192;
const requestTimeoutMs = 8_000;
const handshakeTimeoutMs = 8_000;
const versionMessage =
  "This room uses a different game version. Reload Kart Party to rejoin.";

type Requestable = Exclude<
  ClientMessage,
  | { type: "hello" }
  | { type: "input" }
  | { type: "ping" }
  | { type: "emote" }
  | { type: "phrase" }
>;
/** Close codes after which the room will not take this socket back. */
const finalCloses: Partial<Record<number, [ConnectionStatus, string]>> = {
  4000: ["full", "This room is full."],
  4003: ["kicked", "The host removed you from this room."],
  4004: ["closed", "This room has closed."],
  4005: ["locked", "The host has locked this room."],
  4006: ["replaced", "This seat is active in another tab."],
  4007: ["incompatible", versionMessage],
};
type RequestBody = Requestable extends infer M
  ? M extends { requestId: string }
    ? Omit<M, "requestId">
    : never
  : never;

/**
 * The only connection to an online room. One socket per open room page:
 * it says hello with the saved token, keeps the clock offset fresh, retries
 * with jitter and turns acknowledgements into promises.
 */
export function openRoomSocket(
  code: string,
  identity: Identity,
  listener: (event: RoomEvent) => void,
  options: {
    url?: string;
    WebSocketImpl?: typeof WebSocket;
    fetcher?: typeof fetch;
  } = {},
) {
  const Impl = options.WebSocketImpl ?? WebSocket;
  const url = new URL(
    options.url ??
      `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/rooms/${code}/ws`,
  );
  url.searchParams.set("version", String(roomProtocolVersion));
  let socket: WebSocket | undefined;
  let attempt = 0;
  let stopped = false;
  let token = savedToken(code);
  let retry: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let handshake: ReturnType<typeof setTimeout> | undefined;
  let pings: ReturnType<typeof setTimeout>[] = [];
  let counter = 0;
  const pending = new Map<
    string,
    { resolve: (ack: Ack) => void; timer: ReturnType<typeof setTimeout> }
  >();

  const raw = (message: ClientMessage) => {
    if (socket?.readyState !== Impl.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  };
  const ping = () => raw({ type: "ping", t: clientClock() });

  function settleAll(message: string, retryable = false) {
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, message, ...(retryable ? { retryable } : {}) });
      pending.delete(id);
    }
  }

  function clearConnectionTimers() {
    clearTimeout(handshake);
    clearInterval(heartbeat);
    for (const pingTimer of pings) clearTimeout(pingTimer);
    pings = [];
  }

  function stop(status: ConnectionStatus, message: string) {
    stopped = true;
    clearConnectionTimers();
    settleAll(message);
    if (status === "kicked" || status === "closed") saveToken(code, null);
    listener({ kind: "status", status, message });
  }

  function connect() {
    resetServerClock();
    listener({ kind: "status", status: attempt === 0 ? "connecting" : "reconnecting" });
    const ws = new Impl(url.href);
    socket = ws;
    let activeRaceId: string | undefined;
    let elapsedMs = -1;
    handshake = setTimeout(() => {
      if (socket === ws && !stopped) ws.close();
    }, handshakeTimeoutMs);
    ws.addEventListener("open", () => {
      if (socket !== ws || stopped) return;
      raw({
        type: "hello",
        name: identity.name,
        ...(token ? { token } : {}),
        ...(identity.driver ? { driver: identity.driver } : {}),
        ...(identity.paint ? { paint: identity.paint } : {}),
        ...(identity.body ? { body: identity.body } : {}),
      });
      // A few quick samples give a usable clock offset before GO.
      pings = Array.from({ length: 5 }, (_, i) => setTimeout(ping, i * 150));
      heartbeat = setInterval(ping, 20_000);
    });
    ws.addEventListener("message", (event) => {
      if (socket !== ws || stopped) return;
      let rawMessage: unknown;
      try {
        rawMessage = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const parsed = serverMessageSchema.safeParse(rawMessage);
      if (!parsed.success) return;
      const message = parsed.data;
      switch (message.type) {
        case "welcome":
          if ((message.protocolVersion ?? 1) !== roomProtocolVersion) {
            stop("incompatible", versionMessage);
            ws.close();
            return;
          }
          clearTimeout(handshake);
          attempt = 0;
          token = message.token;
          saveToken(code, message.token);
          listener({ kind: "status", status: "open" });
          listener({ kind: "welcome", playerId: message.playerId });
          return;
        case "pong":
          noteServerTime(message.t, message.serverNow, clientClock());
          return;
        case "room":
          if (message.room.raceId !== activeRaceId) elapsedMs = -1;
          activeRaceId = message.room.raceId;
          listener({ kind: "room", room: message.room });
          return;
        case "race":
          if (
            message.race.raceId !== activeRaceId ||
            message.race.elapsedMs < elapsedMs
          )
            return;
          elapsedMs = message.race.elapsedMs;
          listener({ kind: "race", race: message.race });
          return;
        case "emote":
          listener({
            kind: "emote",
            emote: { id: message.id, playerId: message.playerId, emote: message.emote },
          });
          return;
        case "phrase":
          listener({
            kind: "phrase",
            phrase: {
              id: message.id,
              playerId: message.playerId,
              phrase: message.phrase,
            },
          });
          return;
        case "ack": {
          const entry = pending.get(message.requestId);
          if (!entry) return;
          clearTimeout(entry.timer);
          pending.delete(message.requestId);
          entry.resolve({ ok: message.ok, message: message.message });
          return;
        }
        case "error":
          if (message.code === "not-found") stop("closed", message.message);
          else if (
            message.code === "full" ||
            message.code === "kicked" ||
            message.code === "locked"
          ) {
            stop(message.code, message.message);
          }
          return;
      }
    });
    ws.addEventListener("close", (event) => {
      if (socket !== ws || stopped) return;
      clearConnectionTimers();
      const final = finalCloses[event.code];
      if (final) {
        stop(...final);
        return;
      }
      settleAll("Connection lost. Try again in a moment.", true);
      listener({ kind: "status", status: "reconnecting" });
      retry = setTimeout(connect, reconnectDelay(attempt++));
      // Browsers hide an HTTP rejection from the socket's close event.
      if (attempt === 1 || attempt % 4 === 0) {
        void lookupRoom(code, options.fetcher).then((result) => {
          if (stopped || attempt === 0 || result !== "missing") return;
          clearTimeout(retry);
          stop("closed", "This room has closed.");
          socket?.close(1000, "Room closed");
        });
      }
    });
  }

  connect();

  return {
    request(body: RequestBody): Promise<Ack> {
      const requestId = `r${Date.now().toString(36)}${(counter++).toString(36)}`;
      return new Promise<Ack>((resolve) => {
        if (!raw({ ...body, requestId } as ClientMessage)) {
          resolve({
            ok: false,
            message: "Not connected yet. Try again in a moment.",
            retryable: true,
          });
          return;
        }
        const timer = setTimeout(() => {
          pending.delete(requestId);
          resolve({
            ok: false,
            message: "No answer from the room. Try again.",
            retryable: true,
          });
        }, requestTimeoutMs);
        pending.set(requestId, { resolve, timer });
      });
    },
    /** Fire and forget: a reaction that misses a dropped socket is not retried. */
    emote(emote: KartEmote) {
      raw({ type: "emote", emote });
    },
    phrase(phrase: KartPhrase) {
      raw({ type: "phrase", phrase });
    },
    sendInput(input: KartInput) {
      if (socket && socket.bufferedAmount >= maxBufferedBytes) return;
      raw({ type: "input", input });
    },
    close() {
      stopped = true;
      resetServerClock();
      clearTimeout(retry);
      clearConnectionTimers();
      settleAll("Left the room.");
      socket?.close(1000, "Left");
    },
  };
}

export type RoomSocket = ReturnType<typeof openRoomSocket>;
