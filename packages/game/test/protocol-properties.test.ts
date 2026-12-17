import { describe, expect, it } from "vitest";
import {
  RaceSession,
  clientMessageSchema,
  driverStyles,
  kartBodies,
  kartCpuLevels,
  kartCups,
  kartEmotes,
  kartPaints,
  kartPhraseIds,
  kartSpeedClasses,
  kartTrackIds,
  kartWeathers,
  nicknameSchema,
  raceItemModes,
  roomCodeSchema,
  serverMessageSchema,
} from "../src/index.ts";
import { bool, intBetween, pick, seededRng, type Rng } from "./property.ts";

const idAlphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-";
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ";

function randomTokenPart(rng: Rng, min: number, max: number): string {
  return Array.from({ length: intBetween(rng, min, max) }, () =>
    pick(rng, idAlphabet.split("")),
  ).join("");
}

function validPlayerId(rng: Rng): string {
  return `p-${randomTokenPart(rng, 8, 24)}`;
}

function validToken(rng: Rng): string {
  return randomTokenPart(rng, 32, 48);
}

function validRoomCode(rng: Rng): string {
  return Array.from({ length: 4 }, () => pick(rng, codeAlphabet.split(""))).join("");
}

function validRequestId(rng: Rng): string {
  return `r-${intBetween(rng, 1, 1_000_000)}`;
}

function randomKartInput(rng: Rng, raceId = "race-1") {
  return {
    raceId,
    sequence: intBetween(rng, 0, 1_000_000),
    steer: Math.round((rng() * 2 - 1) * 100) / 100,
    gas: bool(rng),
    brake: bool(rng),
    drift: bool(rng),
  };
}

function randomRoomSettings(rng: Rng) {
  return {
    trackId: pick(rng, kartTrackIds),
    laps: intBetween(rng, 1, 5),
    cpu: intBetween(rng, 0, 7),
    cpuLevel: pick(rng, kartCpuLevels),
    items: pick(rng, raceItemModes),
    speedClass: pick(rng, kartSpeedClasses),
    mode: pick(rng, ["race", "grandPrix", "playlist"] as const),
    cupId: pick(
      rng,
      kartCups.map((cup) => cup.id),
    ),
    mirror: bool(rng),
    weather: pick(rng, kartWeathers),
    bumping: bool(rng),
    itemFrequency: pick(rng, ["scarce", "normal", "plenty"] as const),
  };
}

function randomDriverFields(rng: Rng) {
  return {
    ...(bool(rng) ? { driver: pick(rng, driverStyles).id } : {}),
    ...(bool(rng) ? { paint: pick(rng, kartPaints).id } : {}),
    ...(bool(rng) ? { body: pick(rng, kartBodies) } : {}),
  };
}

const clientBuilders: Array<(rng: Rng) => unknown> = [
  (rng) => ({
    type: "hello",
    name: `Racer${intBetween(rng, 1, 9999)}`,
    ...(bool(rng) ? { token: validToken(rng) } : {}),
    ...randomDriverFields(rng),
  }),
  (rng) => ({
    type: "settings",
    requestId: validRequestId(rng),
    settings: randomRoomSettings(rng),
  }),
  (rng) => ({
    type: "driver",
    requestId: validRequestId(rng),
    style: pick(rng, driverStyles).id,
    ...(bool(rng) ? { paint: pick(rng, kartPaints).id } : {}),
    ...(bool(rng) ? { body: pick(rng, kartBodies) } : {}),
  }),
  (rng) => ({
    type: "start",
    requestId: validRequestId(rng),
    ...(bool(rng) ? { setupVersion: intBetween(rng, 0, 100) } : {}),
  }),
  (rng) => ({
    type: "ready",
    requestId: validRequestId(rng),
    ready: bool(rng),
    ...(bool(rng) ? { setupVersion: intBetween(rng, 0, 100) } : {}),
  }),
  (rng) => ({
    type: "access",
    requestId: validRequestId(rng),
    locked: bool(rng),
    listed: bool(rng),
  }),
  (rng) => ({
    type: "kick",
    requestId: validRequestId(rng),
    playerId: validPlayerId(rng),
  }),
  (rng) => ({
    type: "host",
    requestId: validRequestId(rng),
    playerId: validPlayerId(rng),
  }),
  (rng) => ({ type: "emote", emote: pick(rng, kartEmotes) }),
  (rng) => ({ type: "phrase", phrase: pick(rng, kartPhraseIds) }),
  (rng) => ({
    type: "report",
    requestId: validRequestId(rng),
    playerId: validPlayerId(rng),
  }),
  (rng) => ({ type: "lobby", requestId: validRequestId(rng) }),
  (rng) => ({ type: "end-cup", requestId: validRequestId(rng) }),
  (rng) => ({
    type: "retire",
    requestId: validRequestId(rng),
    raceId: `race-${intBetween(rng, 1, 999)}`,
  }),
  (rng) => ({ type: "input", input: randomKartInput(rng) }),
  (rng) => ({
    type: "item",
    requestId: validRequestId(rng),
    raceId: `race-${intBetween(rng, 1, 999)}`,
  }),
  (rng) => ({
    type: "recover",
    requestId: validRequestId(rng),
    raceId: `race-${intBetween(rng, 1, 999)}`,
  }),
  (rng) => ({ type: "ping", t: Number((rng() * 100_000 - 50_000).toFixed(3)) }),
];

function randomRoomView(rng: Rng) {
  const selfId = validPlayerId(rng);
  return {
    code: validRoomCode(rng),
    phase: pick(rng, ["lobby", "countdown", "racing", "results"] as const),
    settings: randomRoomSettings(rng),
    hostId: bool(rng) ? validPlayerId(rng) : null,
    selfId,
    players: Array.from({ length: intBetween(rng, 0, 4) }, () => ({
      playerId: validPlayerId(rng),
      name: `Racer${intBetween(rng, 1, 9999)}`,
      driver: {
        style: pick(rng, driverStyles).id,
        ...(bool(rng) ? { paint: pick(rng, kartPaints).id } : {}),
        ...(bool(rng) ? { body: pick(rng, kartBodies) } : {}),
      },
      connected: bool(rng),
      ready: bool(rng),
      wins: intBetween(rng, 0, 100),
    })),
    locked: bool(rng),
    listed: bool(rng),
    ...(bool(rng) ? { setupVersion: intBetween(rng, 0, 100) } : {}),
    ...(bool(rng) ? { goAt: intBetween(rng, 0, 1_000_000) } : {}),
    ...(bool(rng) ? { raceId: `race-${intBetween(rng, 1, 999)}` } : {}),
  };
}

function randomRaceView(rng: Rng) {
  const playerId = validPlayerId(rng);
  return RaceSession.create({
    raceId: `race-${intBetween(rng, 1, 9999)}`,
    players: [{ playerId, name: "Ada" }],
    trackId: pick(rng, kartTrackIds),
    laps: 1,
    cpu: intBetween(rng, 0, 2),
    cpuLevel: pick(rng, kartCpuLevels),
    speedClass: pick(rng, kartSpeedClasses),
    items: pick(rng, ["off", "classic", "all"] as const),
  }).view(playerId);
}

const serverBuilders: Array<(rng: Rng) => unknown> = [
  (rng) => ({
    type: "welcome",
    playerId: validPlayerId(rng),
    token: validToken(rng),
    ...(bool(rng) ? { protocolVersion: intBetween(rng, 1, 5) } : {}),
  }),
  (rng) => ({
    type: "room",
    room: randomRoomView(rng),
    serverNow: Number((rng() * 1_000_000).toFixed(3)),
  }),
  (rng) => ({
    type: "race",
    race: randomRaceView(rng),
    serverNow: Number((rng() * 1_000_000).toFixed(3)),
  }),
  (rng) => ({
    type: "ack",
    requestId: validRequestId(rng),
    ok: bool(rng),
    ...(bool(rng) ? { message: "Something went wrong." } : {}),
  }),
  (rng) => ({
    type: "pong",
    t: Number((rng() * 10_000).toFixed(3)),
    serverNow: Number((rng() * 1_000_000).toFixed(3)),
  }),
  (rng) => ({
    type: "emote",
    id: intBetween(rng, 0, 100_000),
    playerId: validPlayerId(rng),
    emote: pick(rng, kartEmotes),
  }),
  (rng) => ({
    type: "phrase",
    id: intBetween(rng, 0, 100_000),
    playerId: validPlayerId(rng),
    phrase: pick(rng, kartPhraseIds),
  }),
  (rng) => ({
    type: "error",
    code: pick(rng, [
      "full",
      "bad-request",
      "rate-limited",
      "not-found",
      "kicked",
      "locked",
    ] as const),
    message: "Something went wrong.",
  }),
];

function expectRoundTrip(
  schema: { parse(input: unknown): unknown },
  raw: unknown,
): void {
  // Messages travel as JSON, so generate the wire form first (this also
  // normalises values such as -0 the same way the network does).
  const parsed = schema.parse(JSON.parse(JSON.stringify(raw)));
  expect(schema.parse(parsed)).toEqual(parsed);
  expect(schema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
}

function randomWireValue(rng: Rng, depth = 0): unknown {
  const maxChoice = depth > 2 ? 5 : 7;
  switch (intBetween(rng, 0, maxChoice - 1)) {
    case 0:
      return null;
    case 1:
      return bool(rng);
    case 2:
      return intBetween(rng, -1000, 1000);
    case 3:
      return Number(((rng() - 0.5) * 1e9).toFixed(intBetween(rng, 0, 4)));
    case 4:
      return pick(rng, [
        "",
        "hello",
        "race",
        "ping",
        "<b>",
        "A".repeat(intBetween(rng, 1, 50)),
      ]);
    case 5:
      return Array.from({ length: intBetween(rng, 0, 3) }, () =>
        randomWireValue(rng, depth + 1),
      );
    default: {
      const keys = [
        "type",
        "requestId",
        "raceId",
        "playerId",
        "name",
        "settings",
        "input",
        "race",
        "room",
        "serverNow",
        "t",
        "emote",
        "phrase",
        "ok",
        "code",
        "message",
      ];
      const value: Record<string, unknown> = {};
      for (let i = intBetween(rng, 0, 4); i > 0; i--) {
        value[pick(rng, keys)] = randomWireValue(rng, depth + 1);
      }
      return value;
    }
  }
}

describe("protocol message schemas (property-based)", () => {
  it("accepts generated valid client messages and round-trips them through parse and JSON", () => {
    const rng = seededRng(0x1234);
    for (const build of clientBuilders) {
      for (let i = 0; i < 12; i++) {
        expectRoundTrip(clientMessageSchema, build(rng));
      }
    }
  });

  it("accepts generated valid server messages and round-trips them through parse and JSON", () => {
    const rng = seededRng(0x5678);
    for (const build of serverBuilders) {
      for (let i = 0; i < 8; i++) {
        expectRoundTrip(serverMessageSchema, build(rng));
      }
    }
  });

  it("never throws on generated garbage and keeps accepted values idempotent", () => {
    const rng = seededRng(0xbeef);
    for (let i = 0; i < 400; i++) {
      const raw = randomWireValue(rng);
      const client = clientMessageSchema.safeParse(raw);
      expect(typeof client.success).toBe("boolean");
      if (client.success) {
        expect(clientMessageSchema.parse(client.data)).toEqual(client.data);
        expect(clientMessageSchema.parse(client.data)).toEqual(
          clientMessageSchema.parse(JSON.parse(JSON.stringify(client.data))),
        );
      }
      const server = serverMessageSchema.safeParse(raw);
      expect(typeof server.success).toBe("boolean");
      if (server.success) {
        expect(serverMessageSchema.parse(server.data)).toEqual(server.data);
        expect(serverMessageSchema.parse(server.data)).toEqual(
          serverMessageSchema.parse(JSON.parse(JSON.stringify(server.data))),
        );
      }
    }
  });

  it("rejects strict-schema mutations of generated messages", () => {
    const check = (
      safeParse: (input: unknown) => { success: boolean },
      builders: Array<(rng: Rng) => unknown>,
      seed: number,
    ) => {
      const rng = seededRng(seed);
      for (const build of builders) {
        for (let i = 0; i < 4; i++) {
          const raw = build(rng) as Record<string, unknown>;
          expect(typeof raw.type).toBe("string");
          const missingType: Record<string, unknown> = { ...raw };
          delete missingType.type;
          for (const bad of [
            null,
            undefined,
            42,
            "ping",
            true,
            [],
            { type: "definitely-not-a-message" },
            { ...raw, type: "definitely-not-a-message" },
            { ...raw, unexpectedExtraKey: true },
            missingType,
          ]) {
            expect(safeParse(bad).success).toBe(false);
          }
        }
      }
    };
    check((value) => clientMessageSchema.safeParse(value), clientBuilders, 0x1111);
    check((value) => serverMessageSchema.safeParse(value), serverBuilders, 0x2222);
  });

  it("rejects generated invalid field values across the protocol", () => {
    const rng = seededRng(0x3333);
    for (let i = 0; i < 100; i++) {
      const badCode = `${validRoomCode(rng).slice(0, intBetween(rng, 0, 2))}${pick(rng, ["I", "O"])}${validRoomCode(rng)}`;
      expect(roomCodeSchema.safeParse(badCode).success).toBe(false);
      expect(
        nicknameSchema.safeParse(
          pick(rng, ["", "   ", "<b>", "a\u0007", "x".repeat(intBetween(rng, 17, 40))]),
        ).success,
      ).toBe(false);
      expect(
        clientMessageSchema.safeParse({
          type: "input",
          input: {
            ...randomKartInput(rng),
            steer: pick(rng, [Number.NaN, Number.POSITIVE_INFINITY, 1.01, -1.01]),
          },
        }).success,
      ).toBe(false);
      expect(
        clientMessageSchema.safeParse({
          type: "input",
          input: { ...randomKartInput(rng), sequence: intBetween(rng, -100, -1) },
        }).success,
      ).toBe(false);
      expect(
        clientMessageSchema.safeParse({
          type: "ping",
          t: pick(rng, [
            Number.NaN,
            Number.POSITIVE_INFINITY,
            Number.NEGATIVE_INFINITY,
          ]),
        }).success,
      ).toBe(false);
      expect(
        serverMessageSchema.safeParse({
          type: "error",
          code: "not-a-real-code",
          message: "nope",
        }).success,
      ).toBe(false);
    }
  });
});
