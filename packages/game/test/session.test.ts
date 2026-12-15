import { describe, expect, it } from "vitest";
import {
  RaceSession,
  finishGraceMs,
  clientMessageSchema,
  roomCodeSchema,
  nicknameSchema,
  parkTrackId,
  harbourTrackId,
  kartPaints,
  defaultKartPaint,
  kartPaintHex,
  kartCpuInput,
  raceResults,
  type KartInput,
} from "../src/index.ts";

const setup = {
  raceId: "race-1",
  players: [
    { playerId: "p-aaaaaaaa", name: "Ada" },
    { playerId: "p-bbbbbbbb", name: "Bo" },
  ],
  trackId: parkTrackId,
  laps: 1 as const,
  cpu: 2,
  items: true,
};
const gas = (sequence: number, raceId = "race-1"): KartInput => ({
  raceId,
  sequence,
  steer: 0,
  gas: true,
  brake: false,
  drift: false,
});

describe("RaceSession", () => {
  it("seeds a shared-clock grid with humans ahead of CPU racers", () => {
    const session = RaceSession.create(setup);
    expect(session.race.launchVersion).toBe(1);
    expect(session.race.drivers.map((d) => Boolean(d.cpu))).toEqual([
      false,
      false,
      true,
      true,
    ]);
  });

  it("paces controls, refuses stale sequences and foreign races", () => {
    const session = RaceSession.create(setup);
    expect(session.input("p-aaaaaaaa", gas(1), 0)).toBe(true);
    expect(session.input("p-aaaaaaaa", gas(2), 10)).toBe(false);
    expect(session.input("p-aaaaaaaa", gas(1), 100)).toBe(false);
    expect(session.input("p-aaaaaaaa", gas(3, "other"), 200)).toBe(false);
    expect(session.input("cpu-1", gas(4), 300)).toBe(false);
    expect(session.input("p-nobody00", gas(5), 300)).toBe(false);
    expect(session.input("p-aaaaaaaa", { nonsense: true }, 400)).toBe(false);
  });

  it("moves a kart that holds the throttle and leaves an idle kart parked", () => {
    const session = RaceSession.create(setup);
    const start = session.race.drivers.map((d) => ({ x: d.x, z: d.z }));
    for (let t = 0, seq = 1; t <= 3000; t += 100, seq++) {
      session.input("p-aaaaaaaa", gas(seq), t);
      session.tick(t);
    }
    const [ada, bo] = session.race.drivers;
    expect(Math.hypot(ada!.x - start[0]!.x, ada!.z - start[0]!.z)).toBeGreaterThan(10);
    expect(Math.hypot(bo!.x - start[1]!.x, bo!.z - start[1]!.z)).toBeLessThan(0.01);
  });

  it("strips the legacy device-timed fields from a restored race", () => {
    // A race saved by an older build: device-timed, with a pose report on a
    // driver. Restoring it must never revive the client-trusted path.
    const stored = {
      ...RaceSession.create(setup).race,
      timingMode: "device-v1",
    } as ReturnType<typeof RaceSession.create>["race"] & { timingMode: string };
    (stored.drivers[0] as { reported?: unknown }).reported = { x: 0, z: 0, at: 0 };
    const session = RaceSession.restore(stored);
    expect(session.race).not.toHaveProperty("timingMode");
    expect(session.race.drivers[0]).not.toHaveProperty("reported");
    expect(session.view("p-aaaaaaaa")).not.toHaveProperty("timingMode");
    // Inputs carrying a pose, and the old finish-report message, are refused.
    expect(
      session.input(
        "p-aaaaaaaa",
        { ...gas(1), pose: { at: 0, x: 0, z: 0, heading: 0, vx: 0, vz: 0 } },
        0,
      ),
    ).toBe(false);
    expect(
      clientMessageSchema.safeParse({
        type: "finish",
        requestId: "f1",
        report: { raceId: "race-1", elapsedMs: 1000, lapsMs: [1000] },
      }).success,
    ).toBe(false);
    expect(
      clientMessageSchema.safeParse({
        type: "input",
        input: {
          ...gas(1),
          pose: { at: 0, x: 0, z: 0, heading: 0, vx: 0, vz: 0 },
        },
      }).success,
    ).toBe(false);
  });

  it("records the actual shared-simulation crossing", () => {
    const session = RaceSession.create({
      ...setup,
      trackId: harbourTrackId,
      cpu: 0,
      items: "off",
    });
    let elapsed = 0;
    for (let sequence = 1; elapsed < 100_000 && !session.race.ended; sequence++) {
      for (const driver of session.race.drivers) {
        session.input(
          driver.playerId,
          {
            raceId: setup.raceId,
            sequence,
            ...kartCpuInput(driver, harbourTrackId, 0.85, elapsed, 0),
          },
          elapsed,
        );
      }
      session.tick(elapsed);
      elapsed += sequence % 2 ? 85 : 115;
    }
    expect(session.race.ended).toBe(true);
    for (const driver of session.race.drivers) {
      expect(driver).toMatchObject({ status: "FINISHED", progress: 1, checkpoint: 8 });
      expect(driver.lapTimeMs).toBeGreaterThan(22_000);
      expect(driver.lapTimes).toEqual([driver.lapTimeMs]);
    }
    const results = raceResults(session.race);
    expect(results).toHaveLength(session.race.drivers.length);
    for (const row of results) {
      expect(row.timeMs).toBeGreaterThan(22_000);
      expect(row.lapsMs).toEqual([row.timeMs]);
      expect(row.dnfReason).toBeUndefined();
    }
  });

  it("ends at the shared deadline even when the next tick runs late", () => {
    const session = RaceSession.create({ ...setup, cpu: 0, items: "off" });
    const id = setup.players[0].playerId;
    for (
      let t = 0, sequence = 1;
      t <= 120_000 && session.race.drivers[0]!.status === "RACING";
      t += 100, sequence++
    ) {
      session.input(
        id,
        {
          raceId: setup.raceId,
          sequence,
          ...kartCpuInput(session.race.drivers[0]!, parkTrackId, 0.85, t, 0),
        },
        t,
      );
      session.tick(t);
    }
    const finish = session.race.drivers[0]!.lapTimeMs!;
    expect(finish).toBeGreaterThan(0);
    expect(session.view(id).finishDeadlineMs).toBe(finish + finishGraceMs);
    session.tick(finish + finishGraceMs + 5000);
    expect(session.race).toMatchObject({
      elapsedMs: finish + finishGraceMs,
      ended: true,
      endReason: "finish-window",
    });
    expect(session.race.drivers[1]!.status).toBe("DNF");
  });

  it("stops item boxes from spawning when items are off", () => {
    const session = RaceSession.create({ ...setup, items: false });
    expect(session.race.itemsWorld?.spawning).toBe(false);
    expect(session.useItem("p-aaaaaaaa", "race-1", 100)).toMatchObject({ ok: false });
  });

  it("survives a JSON round trip mid-race", () => {
    const session = RaceSession.create(setup);
    for (let t = 0, seq = 1; t <= 1000; t += 100, seq++) {
      session.input("p-aaaaaaaa", gas(seq), t);
      session.tick(t);
    }
    const restored = new RaceSession(JSON.parse(JSON.stringify(session.race)));
    expect(restored.tick(1500)).toEqual(session.tick(1500));
  });
});

describe("protocol", () => {
  it("normalises room codes and refuses ambiguous letters", () => {
    expect(roomCodeSchema.parse(" abcd ")).toBe("ABCD");
    expect(roomCodeSchema.safeParse("ABIO").success).toBe(false);
    expect(roomCodeSchema.safeParse("ABC").success).toBe(false);
  });
  it("trims names and refuses markup and control characters", () => {
    expect(nicknameSchema.parse("  Zed ")).toBe("Zed");
    expect(nicknameSchema.safeParse("<b>").success).toBe(false);
    expect(nicknameSchema.safeParse("a\u0007").success).toBe(false);
    expect(nicknameSchema.safeParse("x".repeat(17)).success).toBe(false);
  });
  it("accepts only known client messages", () => {
    expect(clientMessageSchema.safeParse({ type: "ping", t: 1 }).success).toBe(true);
    expect(
      clientMessageSchema.safeParse({ type: "start", requestId: "r1" }).success,
    ).toBe(true);
    expect(clientMessageSchema.safeParse({ type: "start" }).success).toBe(false);
    expect(
      clientMessageSchema.safeParse({ type: "cheat", requestId: "r1" }).success,
    ).toBe(false);
  });
});

describe("phase 1 race options", () => {
  it("offers no items, the classic three, or every item with catch-up luck", () => {
    const off = RaceSession.create({ ...setup, items: "off" });
    expect(off.race.itemsWorld?.spawning).toBe(false);
    const classic = RaceSession.create({ ...setup, items: "classic" });
    expect(classic.race.itemRules).toEqual({ version: 1 });
    const all = RaceSession.create({ ...setup, items: "all" });
    expect(all.race.itemRules).toMatchObject({ version: 2, luck: "position" });
    expect(
      all.race.itemRules?.version === 2 && all.race.itemRules.allowed,
    ).toHaveLength(9);
    // Older rooms stored a boolean.
    expect(RaceSession.create({ ...setup, items: true }).race.itemRules).toMatchObject({
      version: 2,
    });
  });

  it("switches on effects and the daylight look for every race", () => {
    const view = RaceSession.create(setup).view("p-aaaaaaaa");
    expect(view.effectsEnabled).toBe(true);
    expect(view.look).toBe("daylight");
  });

  it("makes CPU racers slower on easy and quicker on hard, in the same order", () => {
    const skills = (cpuLevel: "easy" | "normal" | "hard") =>
      RaceSession.create({ ...setup, cpu: 7, cpuLevel })
        .race.drivers.filter((d) => d.cpu)
        .map((d) => d.skill!);
    const [easy, normal, hard] = [skills("easy"), skills("normal"), skills("hard")];
    easy.forEach((skill, i) => {
      expect(skill).toBeLessThan(normal[i]!);
      expect(normal[i]!).toBeLessThan(hard[i]!);
    });
  });

  it("hard CPU racers finish a lap sooner than easy ones", () => {
    const lap = (cpuLevel: "easy" | "hard") => {
      const session = RaceSession.create({
        ...setup,
        players: [],
        cpu: 1,
        cpuLevel,
        items: "off",
      });
      for (let t = 0; t <= 120_000 && !session.race.ended; t += 100) session.tick(t);
      return session.race.drivers[0]!.lapTimeMs ?? Infinity;
    };
    expect(lap("hard")).toBeLessThan(lap("easy"));
  });
});

describe("kart paint", () => {
  it("names every paint and gives unchosen racers a varied default", () => {
    // Eight to start with, three more earned from Grand Prix results.
    expect(kartPaints).toHaveLength(11);
    expect(new Set(kartPaints.map((p) => p.hex)).size).toBe(11);
    expect(defaultKartPaint(0)).not.toBe(defaultKartPaint(1));
    expect(defaultKartPaint(8)).toBe(defaultKartPaint(0));
    expect(kartPaintHex("lagoon")).toBe("#2fd4c4");
    expect(
      clientMessageSchema.safeParse({
        type: "driver",
        requestId: "r",
        style: "dj",
        paint: "grape",
      }).success,
    ).toBe(true);
    expect(
      clientMessageSchema.safeParse({
        type: "driver",
        requestId: "r",
        style: "dj",
        paint: "plaid",
      }).success,
    ).toBe(false);
  });
});
