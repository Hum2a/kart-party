import {
  SELF,
  env,
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import {
  kartCpuInput,
  maxRoomPlayers,
  publicRoomTtlMs,
  roomProtocolVersion,
  type RaceSession,
  type ServerMessage,
} from "@kart-party/game";
import { maxRoomSockets, seatReservationMs, type KartRoom } from "../src/room.ts";
import { roomCreationLimit } from "../src/directory.ts";
import type { RoomDirectory } from "../src/directory.ts";

type Client = {
  ws: WebSocket;
  messages: ServerMessage[];
  next: <T extends ServerMessage["type"]>(
    type: T,
    where?: (message: Extract<ServerMessage, { type: T }>) => boolean,
  ) => Promise<Extract<ServerMessage, { type: T }>>;
  send: (value: unknown) => void;
};

const open: WebSocket[] = [];
afterEach(() => {
  for (const ws of open.splice(0)) ws.close();
});

async function createRoom(): Promise<string> {
  const response = await SELF.fetch("https://kart.test/api/rooms", { method: "POST" });
  expect(response.status).toBe(201);
  const body = (await response.json()) as { code: string };
  expect(body.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
  return body.code;
}

async function connect(code: string, version?: number): Promise<Client> {
  const url = new URL(`https://kart.test/api/rooms/${code}/ws`);
  if (version !== undefined) url.searchParams.set("version", String(version));
  const response = await SELF.fetch(url, {
    headers: { Upgrade: "websocket" },
  });
  const ws = response.webSocket;
  if (!ws) throw new Error(`No socket (${response.status})`);
  ws.accept();
  open.push(ws);
  const messages: ServerMessage[] = [];
  const waiters: (() => void)[] = [];
  ws.addEventListener("message", (event) => {
    messages.push(JSON.parse(event.data as string) as ServerMessage);
    for (const wake of waiters.splice(0)) wake();
  });
  let read = 0;
  const next: Client["next"] = async (type, where) => {
    for (let spins = 0; spins < 200; spins++) {
      while (read < messages.length) {
        const message = messages[read++]!;
        if (message.type === type && (!where || where(message as never)))
          return message as never;
      }
      await new Promise<void>((resolve) => {
        waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
    const recent = messages
      .slice(-6)
      .map((m) =>
        m.type === "room"
          ? `room:${m.room.phase}:${m.room.grandPrix?.round ?? "-"}`
          : m.type === "ack"
            ? `ack:${m.requestId}:${m.ok}:${m.message ?? ""}`
            : m.type,
      );
    throw new Error(`Timed out waiting for ${type}; last: ${recent.join(", ")}`);
  };
  return { ws, messages, next, send: (value) => ws.send(JSON.stringify(value)) };
}

async function join(code: string, name: string, token?: string) {
  const client = await connect(code);
  client.send({ type: "hello", name, ...(token ? { token } : {}) });
  const welcome = await client.next("welcome");
  const room = await client.next("room");
  return { client, welcome, room: room.room };
}

const roomStub = (code: string) =>
  (env.KART_ROOM as DurableObjectNamespace<KartRoom>).get(
    env.KART_ROOM.idFromName(code),
  );

/** Accelerate the test clock while running the normal shared race reducer. */
async function driveToResults(stub: ReturnType<typeof roomStub>) {
  await runInDurableObject(stub, (instance: KartRoom) => {
    const { session, meta } = instance as unknown as {
      session: RaceSession;
      meta: { goAt: number };
    };
    const raceId = session.race.raceId;
    const trackId = session.view(null).trackId;
    let time = session.race.elapsedMs + 100;
    for (
      let sequence = 10;
      time < 180_000 && !session.race.ended;
      time += 100, sequence++
    ) {
      session.race.drivers.forEach((driver, index) => {
        if (driver.cpu || driver.status !== "RACING") return;
        session.input(
          driver.playerId,
          {
            raceId,
            sequence,
            ...kartCpuInput(driver, trackId, index === 0 ? 0.9 : 0.78, time, index),
          },
          time,
        );
      });
      session.tick(time);
    }
    expect(session.race.ended).toBe(true);
    expect(
      session.race.drivers
        .filter((driver) => !driver.cpu)
        .every((driver) => driver.status === "FINISHED"),
    ).toBe(true);
    meta.goAt = Date.now() - time;
  });
  await runDurableObjectAlarm(stub);
}

describe("room API", () => {
  it("creates rooms, describes them and refuses unknown or malformed codes", async () => {
    const code = await createRoom();
    const found = await SELF.fetch(`https://kart.test/api/rooms/${code.toLowerCase()}`);
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({
      code,
      exists: true,
      players: 0,
      phase: "lobby",
    });
    const missing = await SELF.fetch("https://kart.test/api/rooms/ZZZZ");
    expect(missing.status).toBe(404);
    const malformed = await SELF.fetch("https://kart.test/api/rooms/12");
    expect(malformed.status).toBe(404);
    const health = await SELF.fetch("https://kart.test/api/health");
    expect(await health.json()).toMatchObject({
      ok: true,
      env: "local",
      version: expect.stringMatching(/^\d+\.\d+\.\d+$/),
      commit: expect.any(String),
    });
  });

  it("rate-limits room creation per client address with 429 and Retry-After", async () => {
    const headers = { "CF-Connecting-IP": "203.0.113.7" };
    for (let i = 0; i < roomCreationLimit; i++) {
      const response = await SELF.fetch("https://kart.test/api/rooms", {
        method: "POST",
        headers,
      });
      expect(response.status).toBe(201);
    }
    const limited = await SELF.fetch("https://kart.test/api/rooms", {
      method: "POST",
      headers,
    });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await limited.json()).toMatchObject({ error: "rate-limited" });
    // A different address is unaffected.
    const other = await SELF.fetch("https://kart.test/api/rooms", {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.8" },
    });
    expect(other.status).toBe(201);
    // Loopback is the local dev server. A load test on this machine is not
    // one public address.
    for (let i = 0; i < roomCreationLimit + 1; i++) {
      const local = await SELF.fetch("https://kart.test/api/rooms", {
        method: "POST",
        headers: { "CF-Connecting-IP": "127.0.0.1" },
      });
      expect(local.status).toBe(201);
    }
  });

  it("rejects a WebSocket upgrade from a mismatched Origin", async () => {
    const code = await createRoom();
    const refused = await SELF.fetch(`https://kart.test/api/rooms/${code}/ws`, {
      headers: { Upgrade: "websocket", Origin: "https://elsewhere.example" },
    });
    expect(refused.status).toBe(403);
    const sameSite = await SELF.fetch(`https://kart.test/api/rooms/${code}/ws`, {
      headers: { Upgrade: "websocket", Origin: "https://kart.test" },
    });
    expect(sameSite.status).toBe(101);
    sameSite.webSocket?.accept();
    sameSite.webSocket?.close();
    const localDev = await SELF.fetch(`https://kart.test/api/rooms/${code}/ws`, {
      headers: { Upgrade: "websocket", Origin: "http://localhost:5173" },
    });
    expect(localDev.status).toBe(101);
    localDev.webSocket?.accept();
    localDev.webSocket?.close();
  });

  it("caps sockets per room and rejects oversized messages", async () => {
    const code = await createRoom();
    const clients: Client[] = [];
    for (let i = 0; i < maxRoomSockets; i++) clients.push(await connect(code));
    const overflow = await SELF.fetch(`https://kart.test/api/rooms/${code}/ws`, {
      headers: { Upgrade: "websocket" },
    });
    expect(overflow.status).toBe(429);
    clients[0]!.ws.send("x".repeat(4096));
    const error = await clients[0]!.next("error");
    expect(error.message).toBe("Message too large.");
  });
});

describe("KartRoom", () => {
  it("rejects an incompatible protocol before it allocates a seat", async () => {
    const code = await createRoom();
    const response = await SELF.fetch(
      `https://kart.test/api/rooms/${code}/ws?version=${roomProtocolVersion + 1}`,
      { headers: { Upgrade: "websocket" } },
    );
    const ws = response.webSocket!;
    const closed = new Promise<number>((resolve) =>
      ws.addEventListener("close", (event) => resolve(event.code)),
    );
    ws.accept();
    expect(await closed).toBe(4007);
    const current = await connect(code, roomProtocolVersion);
    current.send({ type: "hello", name: "Ada" });
    expect(await current.next("welcome")).toMatchObject({
      protocolVersion: roomProtocolVersion,
    });
    expect((await current.next("room")).room.players).toHaveLength(1);
  });

  it("makes the first player host and keeps identity across a reconnect", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    expect(ada.room.hostId).toBe(ada.welcome.playerId);
    expect(ada.room.players).toHaveLength(1);
    const bo = await join(code, "Bo");
    expect(bo.room.hostId).toBe(ada.welcome.playerId);
    expect(bo.room.players.map((p) => p.name)).toEqual(["Ada", "Bo"]);

    bo.client.ws.close();
    const again = await join(code, "Bo two", bo.welcome.token);
    expect(again.welcome.playerId).toBe(bo.welcome.playerId);
    expect(
      again.room.players.find((p) => p.playerId === bo.welcome.playerId)?.name,
    ).toBe("Bo two");
  });

  it("refuses host-only intents from other players and validates settings", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    const bo = await join(code, "Bo");
    bo.client.send({ type: "start", requestId: "s1" });
    expect(await bo.client.next("ack")).toMatchObject({ requestId: "s1", ok: false });
    bo.client.send({
      type: "settings",
      requestId: "s2",
      settings: {
        trackId: "harbour-v1",
        laps: 1,
        cpu: 0,
        cpuLevel: "normal",
        items: "off",
        speedClass: "100",
        mode: "race",
        cupId: "starter-cup",
      },
    });
    expect(await bo.client.next("ack")).toMatchObject({ requestId: "s2", ok: false });
    ada.client.send({
      type: "settings",
      requestId: "s3",
      settings: {
        trackId: "harbour-v1",
        laps: 1,
        cpu: 0,
        cpuLevel: "normal",
        items: "off",
        speedClass: "100",
        mode: "race",
        cupId: "starter-cup",
      },
    });
    expect(await ada.client.next("ack")).toMatchObject({ requestId: "s3", ok: true });
    const updated = await bo.client.next(
      "room",
      (m) => m.room.settings.trackId === "harbour-v1",
    );
    expect(updated.room.settings).toEqual({
      trackId: "harbour-v1",
      laps: 1,
      cpu: 0,
      cpuLevel: "normal",
      items: "off",
      speedClass: "100",
      mode: "race",
      cupId: "starter-cup",
      mirror: false,
      weather: "dry",
      bumping: true,
      itemFrequency: "normal",
    });
    ada.client.send({
      type: "settings",
      requestId: "s4",
      settings: {
        trackId: "nowhere",
        laps: 9,
        cpu: 0,
        cpuLevel: "normal",
        items: "off",
        speedClass: "100",
        mode: "race",
        cupId: "starter-cup",
      },
    });
    expect(await ada.client.next("error")).toMatchObject({ code: "bad-request" });
  });

  it("rejects a client finish and persists the crossings timed by the room", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    const bo = await join(code, "Bo");
    ada.client.send({
      type: "settings",
      requestId: "set",
      settings: {
        trackId: "party-ring-v1",
        laps: 1,
        cpu: 1,
        cpuLevel: "hard",
        items: "all",
        speedClass: "100",
        mode: "race",
        cupId: "starter-cup",
      },
    });
    await ada.client.next("ack", (m) => m.requestId === "set");
    bo.client.send({ type: "ready", requestId: "bo-ready", ready: true });
    await bo.client.next("ack", (m) => m.requestId === "bo-ready");
    ada.client.send({ type: "start", requestId: "go" });
    expect(await ada.client.next("ack", (m) => m.requestId === "go")).toMatchObject({
      ok: true,
    });
    const countdown = await bo.client.next("room", (m) => m.room.phase === "countdown");
    expect(countdown.room.goAt).toBeGreaterThan(countdown.serverNow);
    const grid = await bo.client.next("race");
    expect(grid.race.selfPlayerId).toBe(bo.welcome.playerId);
    expect(
      grid.race.participants.length + (grid.race.nearby?.length ?? 0),
    ).toBeGreaterThan(0);
    const raceId = countdown.room.raceId!;

    // Jump past GO, then fire the alarm.
    const stub = roomStub(code);
    await runInDurableObject(stub, (_instance, state) => state.storage.deleteAlarm());
    await evictDurableObject(stub);
    await runInDurableObject(stub, async (_instance, state) => {
      expect(await state.storage.getAlarm()).toBe(countdown.room.goAt);
    });
    await runInDurableObject(stub, (instance: KartRoom) => {
      const meta = (instance as unknown as { meta: { goAt: number } }).meta;
      meta.goAt = Date.now() - 1_000;
    });
    await runDurableObjectAlarm(stub);
    await ada.client.next("room", (m) => m.room.phase === "racing");

    ada.client.send({
      type: "input",
      input: { raceId, sequence: 1, steer: 0, gas: true, brake: false, drift: false },
    });
    // The old finish-report message is no longer part of the protocol.
    ada.client.send({
      type: "finish",
      requestId: "f1",
      report: { raceId, elapsedMs: 18_000, lapsMs: [18_000] },
    });
    expect(await ada.client.next("error")).toMatchObject({ code: "bad-request" });
    await driveToResults(stub);
    const results = await ada.client.next("room", (m) => m.room.phase === "results");
    const humans = results.room.results!.filter((row) => !row.cpu);
    expect(humans).toHaveLength(2);
    expect(humans.every((row) => row.timeMs! > 18_000)).toBe(true);
    for (const player of results.room.players)
      expect(player.wins).toBe(
        results.room.results![0]!.playerId === player.playerId ? 1 : 0,
      );

    // Settlement, wins and lobby expiry survive a restart after the result was saved.
    await runInDurableObject(stub, (_instance, state) => state.storage.deleteAlarm());
    await evictDurableObject(stub);
    await runInDurableObject(stub, (_instance, state) => {
      expect(state.storage.kv.get("race")).toMatchObject({ raceId, ended: true });
    });
    const back = await join(code, "Ada", ada.welcome.token);
    expect(back.room.results).toEqual(results.room.results);
    expect(back.room.players.map((player) => player.wins)).toEqual(
      results.room.players.map((player) => player.wins),
    );
    await runInDurableObject(stub, async (_instance, state) => {
      expect(await state.storage.getAlarm()).toBeGreaterThan(Date.now());
    });

    back.client.send({ type: "lobby", requestId: "back" });
    expect(await back.client.next("ack", (m) => m.requestId === "back")).toMatchObject({
      ok: true,
    });
    await bo.client.next("room", (m) => m.room.phase === "lobby");
  });

  it.each(["before", "after"] as const)(
    "keeps one result per racer and one win when a socket is lost %s the finish",
    async (disconnect) => {
      const code = await createRoom();
      const host = await join(code, "Ada");
      const guest = await join(code, "Bo");
      host.client.send({
        type: "settings",
        requestId: "set",
        settings: { ...host.room.settings, trackId: "party-ring-v1", laps: 1, cpu: 0 },
      });
      expect(await host.client.next("ack", (m) => m.requestId === "set")).toMatchObject(
        {
          ok: true,
        },
      );
      guest.client.send({ type: "ready", requestId: "ready", ready: true });
      await guest.client.next("ack", (m) => m.requestId === "ready");
      host.client.send({ type: "start", requestId: "start" });
      expect(
        await host.client.next("ack", (m) => m.requestId === "start"),
      ).toMatchObject({
        ok: true,
      });

      const stub = roomStub(code);
      await runInDurableObject(stub, (instance) => {
        const { meta } = instance as unknown as { meta: { goAt: number } };
        meta.goAt = Date.now() - 1_000;
      });
      await runDurableObjectAlarm(stub);
      const racing = await host.client.next("room", (m) => m.room.phase === "racing");
      const raceId = racing.room.raceId!;
      const guestId = guest.welcome.playerId;
      const closeGuest = async () => {
        guest.client.ws.close();
        await host.client.next("room", (m) =>
          m.room.players.some((p) => p.playerId === guestId && !p.connected),
        );
      };

      if (disconnect === "before") await closeGuest();

      // Remove the scheduled tick, then recreate the object with its real storage.
      await runInDurableObject(stub, (_instance, state) => state.storage.deleteAlarm());
      await evictDurableObject(stub);
      await runInDurableObject(stub, async (_instance, state) => {
        expect(state.storage.kv.get("race")).toMatchObject({ raceId, ended: false });
        expect(await state.storage.getAlarm()).not.toBeNull();
      });
      if (disconnect === "before") {
        const back = await join(code, "Bo", guest.welcome.token);
        expect(back.welcome.playerId).toBe(guestId);
        expect(back.room).toMatchObject({ phase: "racing", raceId });
      }

      await driveToResults(stub);
      const { room: results } = await host.client.next(
        "room",
        (m) => m.room.phase === "results",
      );
      if (disconnect === "after") await closeGuest();

      await evictDurableObject(stub);
      const back = await join(code, "Bo", guest.welcome.token);
      expect(back.welcome.playerId).toBe(guestId);
      expect(back.room.results).toEqual(results.results);
      expect(results.results).toHaveLength(2);
      expect(new Set(results.results!.map((row) => row.playerId))).toEqual(
        new Set([host.welcome.playerId, guestId]),
      );
      expect(results.results!.every((row) => row.timeMs != null)).toBe(true);

      // Retry the same intent after reconnect. The committed results must not change.
      for (let replay = 0; replay < 2; replay++) {
        back.client.send({ type: "retire", requestId: "retry", raceId });
        expect(
          await back.client.next("ack", (m) => m.requestId === "retry"),
        ).toMatchObject({
          ok: false,
        });
      }
      await runDurableObjectAlarm(stub);
      const observer = await join(code, "Bo", guest.welcome.token);
      expect(observer.room.results).toEqual(results.results);
      for (const player of observer.room.players) {
        expect(player.wins).toBe(
          player.playerId === results.results![0]!.playerId ? 1 : 0,
        );
      }
    },
  );

  it("refuses unknown players and oversized or malformed messages", async () => {
    const code = await createRoom();
    const stranger = await connect(code);
    stranger.send({ type: "start", requestId: "x" });
    expect(await stranger.next("error")).toMatchObject({ code: "bad-request" });
    stranger.ws.send("not json");
    expect(await stranger.next("error")).toMatchObject({ code: "bad-request" });
    stranger.send({ type: "hello", name: "x".repeat(3000) });
    expect(await stranger.next("error")).toMatchObject({ code: "bad-request" });
    stranger.send({ type: "hello", name: "<script>" });
    expect(await stranger.next("error")).toMatchObject({ code: "bad-request" });
  });

  it("caps a room at eight connected players", async () => {
    const code = await createRoom();
    for (let i = 0; i < 8; i++) await join(code, `P${i}`);
    const late = await connect(code);
    late.send({ type: "hello", name: "Late" });
    expect(await late.next("error")).toMatchObject({ code: "full" });
  });
});

describe("phase 1 options", () => {
  it("gives each racer a kart paint and lets them change it", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    const bo = await join(code, "Bo");
    const paints = bo.room.players.map((p) => p.driver.paint);
    expect(paints[0]).toBeTruthy();
    expect(paints[0]).not.toBe(paints[1]);
    bo.client.send({ type: "driver", requestId: "d1", style: "dj", paint: "grape" });
    expect(await bo.client.next("ack", (m) => m.requestId === "d1")).toMatchObject({
      ok: true,
    });
    const seen = await ada.client.next("room", (m) =>
      m.room.players.some((p) => p.driver.paint === "grape"),
    );
    expect(seen.room.players.find((p) => p.name === "Bo")?.driver).toEqual({
      style: "dj",
      paint: "grape",
    });
  });

  it("upgrades settings saved before CPU levels and item modes", async () => {
    const code = await createRoom();
    const stub = roomStub(code);
    await runInDurableObject(stub, (_instance, state) => {
      const meta = state.storage.kv.get<{ settings: unknown }>("meta")!;
      state.storage.kv.put("meta", {
        ...meta,
        settings: { trackId: "parkside-v1", laps: 2, cpu: 5, items: false },
      });
    });
    await evictDurableObject(stub);
    const ada = await join(code, "Ada");
    expect(ada.room.settings).toEqual({
      trackId: "parkside-v1",
      laps: 2,
      cpu: 5,
      cpuLevel: "normal",
      items: "off",
      speedClass: "100",
      mode: "race",
      cupId: "starter-cup",
      mirror: false,
      weather: "dry",
      bumping: true,
      itemFrequency: "normal",
    });
  });
});

describe("legacy device-timed races", () => {
  it("never resumes a restored device-v1 race: the room returns to its lobby", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    ada.client.send({ type: "start", requestId: "go" });
    const countdown = await ada.client.next(
      "room",
      (m) => m.room.phase === "countdown" || m.room.phase === "racing",
    );
    expect(countdown.room.raceId).toBeTruthy();
    // Simulate a race saved by an older build, then restart the room.
    const stub = roomStub(code);
    await runInDurableObject(stub, (_instance, state) => {
      const race = state.storage.kv.get<Record<string, unknown>>("race")!;
      state.storage.kv.put("race", { ...race, timingMode: "device-v1" });
    });
    await evictDurableObject(stub);
    const back = await join(code, "Ada", ada.welcome.token);
    expect(back.room.phase).toBe("lobby");
    expect(back.room.raceId).toBeUndefined();
    await runInDurableObject(stub, (_instance, state) => {
      expect(state.storage.kv.get("race")).toBeUndefined();
      const meta = state.storage.kv.get<{ phase: string }>("meta")!;
      expect(meta.phase).toBe("lobby");
    });
  });
});

describe("Grand Prix rooms", () => {
  it("runs the cup's tracks in order and keeps a running table", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    ada.client.send({
      type: "settings",
      requestId: "gp",
      settings: {
        trackId: "party-ring-v1",
        laps: 1,
        cpu: 1,
        cpuLevel: "normal",
        items: "off",
        speedClass: "100",
        mode: "grandPrix",
        cupId: "reverse-cup",
      },
    });
    await ada.client.next("ack", (m) => m.requestId === "gp");
    const stub = roomStub(code);
    const tracks: string[] = [];
    for (let round = 1; round <= 3; round++) {
      ada.client.send({ type: "start", requestId: `start-${round}` });
      expect(
        await ada.client.next("ack", (m) => m.requestId === `start-${round}`),
      ).toMatchObject({ ok: true });
      // The room broadcasts the countdown and the grid before it acknowledges the start.
      const racing = [...ada.client.messages]
        .reverse()
        .find(
          (m): m is Extract<ServerMessage, { type: "room" }> =>
            m.type === "room" && m.room.phase === "countdown",
        )!;
      const grid = [...ada.client.messages]
        .reverse()
        .find(
          (m): m is Extract<ServerMessage, { type: "race" }> =>
            m.type === "race" && m.race.raceId === racing.room.raceId,
        )!;
      tracks.push(grid.race.trackId);
      await runInDurableObject(stub, (instance: KartRoom) => {
        (instance as unknown as { meta: { goAt: number } }).meta.goAt =
          Date.now() - 1_000;
      });
      await runDurableObjectAlarm(stub);
      await driveToResults(stub);
      const results = await ada.client.next(
        "room",
        (m) => m.room.phase === "results" && m.room.grandPrix?.round === round,
      );
      expect(results.room.grandPrix).toMatchObject({ cupId: "reverse-cup", total: 3 });
      expect(results.room.grandPrix!.table).toHaveLength(2);
    }
    expect(tracks).toEqual(["harbour-v1", "party-ring-v1", "parkside-v1"]);

    // Starting again after the final race begins a new Grand Prix.
    ada.client.send({ type: "start", requestId: "again" });
    const fresh = await ada.client.next(
      "room",
      (m) => m.room.phase === "countdown" && m.room.grandPrix?.round === 0,
    );
    expect(fresh.room.grandPrix!.table).toEqual([]);
  });
});

const raceSettings = {
  trackId: "party-ring-v1",
  laps: 1,
  cpu: 0,
  cpuLevel: "normal",
  items: "off",
  speedClass: "100",
  mode: "race",
  cupId: "starter-cup",
} as const;

async function goRacing(code: string, host: Client) {
  host.send({ type: "start", requestId: "race-go" });
  expect(await host.next("ack", (m) => m.requestId === "race-go")).toMatchObject({
    ok: true,
  });
  const stub = roomStub(code);
  await runInDurableObject(stub, (instance: KartRoom) => {
    (instance as unknown as { meta: { goAt: number } }).meta.goAt = Date.now() - 1_000;
  });
  await runDurableObjectAlarm(stub);
  await host.next("room", (m) => m.room.phase === "racing");
}

async function publicCodes(): Promise<string[]> {
  const response = await SELF.fetch("https://kart.test/api/rooms/public");
  expect(response.status).toBe(200);
  const body = (await response.json()) as { rooms: { code: string }[] };
  return body.rooms.map((room) => room.code);
}

/** The list is updated after the room replies, so give it a moment. */
async function eventually(check: () => Promise<boolean>) {
  for (let i = 0; i < 40; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The public list never caught up.");
}

describe("online polish", () => {
  it("waits for every racer to be ready, then clears readiness for the next race", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    const bo = await join(code, "Bo");
    const cy = await join(code, "Cy");
    ada.client.send({ type: "start", requestId: "early" });
    expect(await ada.client.next("ack", (m) => m.requestId === "early")).toMatchObject({
      ok: false,
      message: "Waiting for 2 racers to get ready.",
    });
    bo.client.send({ type: "ready", requestId: "b", ready: true });
    await bo.client.next("ack", (m) => m.requestId === "b");
    const seen = await ada.client.next("room", (m) =>
      m.room.players.some((p) => p.name === "Bo" && p.ready),
    );
    expect(seen.room.players.find((p) => p.name === "Cy")?.ready).toBe(false);
    // A racer who has gone does not hold the race up.
    cy.client.ws.close();
    await ada.client.next("room", (m) =>
      m.room.players.some((p) => p.name === "Cy" && !p.connected),
    );
    ada.client.send({ type: "start", requestId: "go" });
    expect(await ada.client.next("ack", (m) => m.requestId === "go")).toMatchObject({
      ok: true,
    });
    const countdown = [...ada.client.messages]
      .reverse()
      .find(
        (m): m is Extract<ServerMessage, { type: "room" }> =>
          m.type === "room" && m.room.phase === "countdown",
      )!;
    expect(countdown.room.players.every((p) => !p.ready)).toBe(true);
    bo.client.send({ type: "ready", requestId: "mid", ready: true });
    expect(await bo.client.next("ack", (m) => m.requestId === "mid")).toMatchObject({
      ok: false,
    });
  });

  it("puts a returning racer back in their kart and lets a late joiner watch", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    const bo = await join(code, "Bo");
    ada.client.send({
      type: "settings",
      requestId: "race-set",
      settings: raceSettings,
    });
    await ada.client.next("ack", (m) => m.requestId === "race-set");
    bo.client.send({ type: "ready", requestId: "r", ready: true });
    await bo.client.next("ack", (m) => m.requestId === "r");
    await goRacing(code, ada.client);
    bo.client.ws.close();
    await ada.client.next("room", (m) =>
      m.room.players.some((p) => p.name === "Bo" && !p.connected),
    );
    const back = await join(code, "Bo", bo.welcome.token);
    expect(back.welcome.playerId).toBe(bo.welcome.playerId);
    expect(back.room.phase).toBe("racing");
    const view = await back.client.next("race");
    expect(view.race.selfPlayerId).toBe(bo.welcome.playerId);
    expect(view.race.inputCursor).toBeGreaterThanOrEqual(0);

    const late = await join(code, "Cy");
    const watching = await late.client.next("race");
    expect(watching.race.selfPlayerId).toBeNull();
    expect(watching.race.participants.map((p) => p.name).sort()).toEqual(["Ada", "Bo"]);
  });

  it("moves a seat to a returning connection and closes the previous socket", async () => {
    const code = await createRoom();
    const first = await join(code, "First tab");
    const closed = new Promise<number>((resolve) =>
      first.client.ws.addEventListener("close", (event) => resolve(event.code)),
    );
    const second = await join(code, "Second tab", first.welcome.token);
    expect(await closed).toBe(4006);
    expect(second.welcome.playerId).toBe(first.welcome.playerId);
    expect(second.room.hostId).toBe(first.welcome.playerId);
    expect(second.room.players).toHaveLength(1);
  });

  it("invalidates ready votes when the setup changes and rejects an older vote", async () => {
    const code = await createRoom();
    const host = await join(code, "Ada");
    const guest = await join(code, "Bo");
    guest.client.send({
      type: "ready",
      requestId: "ready",
      ready: true,
      setupVersion: guest.room.setupVersion,
    });
    expect(
      await guest.client.next("ack", (m) => m.requestId === "ready"),
    ).toMatchObject({ ok: true });
    host.client.send({ type: "settings", requestId: "change", settings: raceSettings });
    expect(
      await host.client.next("ack", (m) => m.requestId === "change"),
    ).toMatchObject({ ok: true });
    const updated = await guest.client.next("room", (m) => m.room.setupVersion === 1);
    expect(updated.room.players.every((row) => !row.ready)).toBe(true);
    guest.client.send({
      type: "ready",
      requestId: "stale",
      ready: true,
      setupVersion: 0,
    });
    expect(
      await guest.client.next("ack", (m) => m.requestId === "stale"),
    ).toMatchObject({
      ok: false,
      message: "The race setup changed. Check it and get ready again.",
    });
  });

  it("keeps cup rules fixed until the host ends the cup between races", async () => {
    const code = await createRoom();
    const host = await join(code, "Ada");
    const cupSettings = { ...raceSettings, mode: "grandPrix" };
    host.client.send({ type: "settings", requestId: "cup", settings: cupSettings });
    await host.client.next("ack", (m) => m.requestId === "cup");
    await goRacing(code, host.client);
    host.client.send({
      type: "retire",
      requestId: "retire",
      raceId: (
        host.client.messages.find(
          (m) => m.type === "room" && m.room.phase === "racing",
        ) as Extract<ServerMessage, { type: "room" }>
      ).room.raceId,
    });
    expect(
      await host.client.next("ack", (m) => m.requestId === "retire"),
    ).toMatchObject({ ok: true });
    expect(
      host.client.messages.find((m) => m.type === "room" && m.room.phase === "results"),
    ).toMatchObject({
      room: { results: [{ dnfReason: "retired" }] },
    });
    host.client.send({ type: "settings", requestId: "change", settings: raceSettings });
    expect(
      await host.client.next("ack", (m) => m.requestId === "change"),
    ).toMatchObject({
      ok: false,
      message: "End the cup before changing its rules.",
    });
    host.client.send({ type: "end-cup", requestId: "end" });
    expect(await host.client.next("ack", (m) => m.requestId === "end")).toMatchObject({
      ok: true,
    });
    host.client.send({
      type: "settings",
      requestId: "after-end",
      settings: raceSettings,
    });
    expect(
      await host.client.next("ack", (m) => m.requestId === "after-end"),
    ).toMatchObject({ ok: true });
  });

  it("lets only the host remove racers, pass the host on and lock the room", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    const bo = await join(code, "Bo");
    const cy = await join(code, "Cy");
    bo.client.send({ type: "kick", requestId: "k0", playerId: cy.welcome.playerId });
    expect(await bo.client.next("ack", (m) => m.requestId === "k0")).toMatchObject({
      ok: false,
    });
    ada.client.send({ type: "kick", requestId: "k1", playerId: ada.welcome.playerId });
    expect(await ada.client.next("ack", (m) => m.requestId === "k1")).toMatchObject({
      ok: false,
    });

    const closed = new Promise<number>((resolve) =>
      cy.client.ws.addEventListener("close", (event) => resolve(event.code)),
    );
    ada.client.send({ type: "kick", requestId: "k2", playerId: cy.welcome.playerId });
    expect(await ada.client.next("ack", (m) => m.requestId === "k2")).toMatchObject({
      ok: true,
    });
    expect(await cy.client.next("error")).toMatchObject({ code: "kicked" });
    expect(await closed).toBe(4003);
    const roster = await bo.client.next("room", (m) => m.room.players.length === 2);
    expect(roster.room.players.map((p) => p.name)).toEqual(["Ada", "Bo"]);

    ada.client.send({ type: "host", requestId: "h1", playerId: bo.welcome.playerId });
    expect(await ada.client.next("ack", (m) => m.requestId === "h1")).toMatchObject({
      ok: true,
    });
    // The room broadcasts the new host before it acknowledges.
    expect(
      ada.client.messages.some(
        (m) => m.type === "room" && m.room.hostId === bo.welcome.playerId,
      ),
    ).toBe(true);
    ada.client.send({ type: "access", requestId: "a0", locked: true, listed: false });
    expect(await ada.client.next("ack", (m) => m.requestId === "a0")).toMatchObject({
      ok: false,
    });

    bo.client.send({ type: "access", requestId: "a1", locked: true, listed: false });
    expect(await bo.client.next("ack", (m) => m.requestId === "a1")).toMatchObject({
      ok: true,
    });
    await ada.client.next("room", (m) => m.room.locked);
    const stranger = await connect(code);
    stranger.send({ type: "hello", name: "Dee" });
    expect(await stranger.next("error")).toMatchObject({ code: "locked" });
    // Someone already on the roster can still come back.
    ada.client.ws.close();
    const back = await join(code, "Ada", ada.welcome.token);
    expect(back.welcome.playerId).toBe(ada.welcome.playerId);
  });

  it("passes emotes to everyone in the room and limits bursts", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    const bo = await join(code, "Bo");
    ada.client.send({ type: "emote", emote: "wave" });
    const got = await bo.client.next("emote");
    expect(got).toMatchObject({ playerId: ada.welcome.playerId, emote: "wave" });
    for (let i = 0; i < 6; i++) ada.client.send({ type: "emote", emote: "fire" });
    ada.client.send({ type: "ping", t: 1 });
    await ada.client.next("pong");
    const fires = ada.client.messages.filter(
      (m) => m.type === "emote" && m.emote === "fire",
    );
    // A burst of four, and the wave already used one.
    expect(fires.length).toBe(3);
    ada.client.send({ type: "emote", emote: "banana" });
    expect(await ada.client.next("error")).toMatchObject({ code: "bad-request" });
  });

  it("passes preset phrases and stores anonymous report notes (#103)", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    const bo = await join(code, "Bo");
    ada.client.send({ type: "phrase", phrase: "good-race" });
    expect(await bo.client.next("phrase")).toMatchObject({
      playerId: ada.welcome.playerId,
      phrase: "good-race",
    });
    // Free text is not a phrase: the fixed vocabulary is the whole of chat.
    ada.client.send({ type: "phrase", phrase: "anything at all" });
    expect(await ada.client.next("error")).toMatchObject({ code: "bad-request" });

    ada.client.send({
      type: "report",
      requestId: "rep1",
      playerId: bo.welcome.playerId,
    });
    expect(await ada.client.next("ack", (m) => m.requestId === "rep1")).toMatchObject({
      ok: true,
    });
    // Reporting yourself is refused, and a repeat report adds no second note.
    ada.client.send({
      type: "report",
      requestId: "rep2",
      playerId: ada.welcome.playerId,
    });
    expect(await ada.client.next("ack", (m) => m.requestId === "rep2")).toMatchObject({
      ok: false,
    });
    ada.client.send({
      type: "report",
      requestId: "rep3",
      playerId: bo.welcome.playerId,
    });
    await ada.client.next("ack", (m) => m.requestId === "rep3");
    const notes = await runInDurableObject(roomStub(code), (_instance, state) =>
      state.storage.kv.get<{ code: string; at: number; playerId: string }[]>("reports"),
    );
    expect(notes).toHaveLength(1);
    expect(notes![0]).toMatchObject({ code, playerId: bo.welcome.playerId });
    expect(notes![0]).not.toHaveProperty("reporterId");
  });

  it("lists a public room while it is open and drops it when locked", async () => {
    const code = await createRoom();
    const ada = await join(code, "Ada");
    expect(await publicCodes()).not.toContain(code);
    ada.client.send({ type: "access", requestId: "list", locked: false, listed: true });
    await ada.client.next("ack", (m) => m.requestId === "list");
    await eventually(async () => (await publicCodes()).includes(code));
    const response = await SELF.fetch("https://kart.test/api/rooms/public");
    const { rooms } = (await response.json()) as { rooms: Record<string, unknown>[] };
    const entry = rooms.find((room) => room.code === code)!;
    expect(entry).toMatchObject({ players: 1, phase: "lobby", mode: "race" });
    expect(JSON.stringify(entry)).not.toContain("Ada");

    ada.client.send({ type: "access", requestId: "lock", locked: true, listed: true });
    await ada.client.next("ack", (m) => m.requestId === "lock");
    await eventually(async () => !(await publicCodes()).includes(code));

    ada.client.send({ type: "access", requestId: "open", locked: false, listed: true });
    await ada.client.next("ack", (m) => m.requestId === "open");
    await eventually(async () => (await publicCodes()).includes(code));

    // The directory may still have the old listing when a room is restored.
    await evictDurableObject(roomStub(code));
    ada.client.send({
      type: "access",
      requestId: "hide",
      locked: false,
      listed: false,
    });
    await ada.client.next("ack", (m) => m.requestId === "hide");
    await eventually(async () => !(await publicCodes()).includes(code));

    ada.client.send({ type: "access", requestId: "show", locked: false, listed: true });
    await ada.client.next("ack", (m) => m.requestId === "show");
    await eventually(async () => (await publicCodes()).includes(code));
    ada.client.ws.close();
    await eventually(async () => !(await publicCodes()).includes(code));
  });

  it("renews an unchanged public lobby without changing its sort timestamp", async () => {
    const code = await createRoom();
    const host = await join(code, "Ada");
    host.client.send({
      type: "access",
      requestId: "list",
      locked: false,
      listed: true,
    });
    await host.client.next("ack", (message) => message.requestId === "list");
    await eventually(async () => (await publicCodes()).includes(code));
    const directory = (env.ROOM_DIRECTORY as DurableObjectNamespace<RoomDirectory>).get(
      env.ROOM_DIRECTORY.idFromName("public"),
    );
    const original = (await directory.list(Date.now())).find(
      (room) => room.code === code,
    )!;
    const stub = roomStub(code);
    for (let renewal = 0; renewal < 2; renewal++) {
      await runInDurableObject(directory, (_instance, state) => {
        const rooms =
          state.storage.kv.get<{ code: string; refreshedAt?: number }[]>("rooms")!;
        rooms.find((room) => room.code === code)!.refreshedAt =
          Date.now() - publicRoomTtlMs;
        state.storage.kv.put("rooms", rooms);
      });
      expect(await publicCodes()).not.toContain(code);
      await runInDurableObject(stub, (instance) => {
        (instance as unknown as { listingRenewAt: number }).listingRenewAt = Date.now();
      });
      await runDurableObjectAlarm(stub);
      await eventually(async () => (await publicCodes()).includes(code));
      expect(
        (await directory.list(Date.now())).find((room) => room.code === code),
      ).toEqual(original);
    }
  });

  it("opens an expired seat to both direct invites and Quick Play", async () => {
    const code = await createRoom();
    const host = await join(code, "Ada");
    const guest = await join(code, "Bo");
    for (let i = 2; i < maxRoomPlayers; i++) await join(code, `P${i}`);
    host.client.send({
      type: "access",
      requestId: "list",
      locked: false,
      listed: true,
    });
    await host.client.next("ack", (message) => message.requestId === "list");

    guest.client.ws.close();
    const reserved = await host.client.next("room", (message) =>
      message.room.players.some(
        (player) => player.playerId === guest.welcome.playerId && !player.connected,
      ),
    );
    expect(
      reserved.room.players.find((player) => player.playerId === guest.welcome.playerId)
        ?.reservedUntil,
    ).toBeGreaterThan(reserved.serverNow);
    const describe = async () =>
      (await SELF.fetch(`https://kart.test/api/rooms/${code}`)).json();
    expect(await describe()).toMatchObject({
      players: maxRoomPlayers - 1,
      openSeats: 0,
    });
    expect(await publicCodes()).not.toContain(code);

    const stub = roomStub(code);
    await runInDurableObject(stub, (instance) => {
      const state = instance as unknown as {
        players: Map<string, { disconnectedAt?: number }>;
        listingRecheckAt: number;
      };
      const now = Date.now();
      state.players.get(guest.welcome.playerId)!.disconnectedAt =
        now - seatReservationMs;
      state.listingRecheckAt = now;
    });
    await runDurableObjectAlarm(stub);
    expect(await describe()).toMatchObject({
      players: maxRoomPlayers - 1,
      openSeats: 1,
    });
    await eventually(async () => (await publicCodes()).includes(code));

    const replacement = await join(code, "New racer");
    expect(replacement.room.players).toHaveLength(maxRoomPlayers);
    expect(
      replacement.room.players.some(
        (player) => player.playerId === guest.welcome.playerId,
      ),
    ).toBe(false);
    await eventually(async () => !(await publicCodes()).includes(code));
  });
});
