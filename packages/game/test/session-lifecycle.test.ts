import { describe, expect, it } from "vitest";
import {
  RaceSession,
  parkTrackId,
  raceItemMode,
  raceResults,
  type KartInput,
} from "../src/index.ts";

const players = [
  { playerId: "p-aaaaaaaa", name: "Ada" },
  { playerId: "p-bbbbbbbb", name: "Bo" },
];
const setup = {
  raceId: "race-1",
  players,
  trackId: parkTrackId,
  laps: 1 as const,
  cpu: 1,
  items: "off" as const,
};
const gas = (sequence: number): KartInput => ({
  raceId: "race-1",
  sequence,
  steer: 0,
  gas: true,
  brake: false,
  drift: false,
});

describe("race item mode", () => {
  it("maps the older boolean and the named modes onto one rule", () => {
    expect(raceItemMode(true)).toBe("all");
    expect(raceItemMode(false)).toBe("off");
    expect(raceItemMode("classic")).toBe("classic");
  });
});

describe("RaceSession lifecycle", () => {
  it("ignores controls once the race has ended or the clock is not a number", () => {
    const session = RaceSession.create(setup);
    const id = players[0]!.playerId;
    expect(session.input(id, gas(1), Number.NaN)).toBe(false);
    expect(session.input(id, gas(1), Number.POSITIVE_INFINITY)).toBe(false);
    session.end();
    expect(session.race).toMatchObject({ ended: true, endReason: "host-ended" });
    expect(session.race.drivers.find((driver) => driver.playerId === id)).toMatchObject(
      {
        status: "DNF",
        dnfReason: "host-ended",
      },
    );
    expect(session.input(id, gas(1), 100)).toBe(false);
    expect(session.useItem(id, "race-1", 100)).toEqual({
      ok: false,
      message: "Items work only while you are racing.",
    });
    const results = raceResults(session.race);
    expect(results.find((row) => row.playerId === id)).toMatchObject({
      name: "Ada",
      timeMs: null,
      dnfReason: "host-ended",
      cpu: false,
    });
    expect(results.some((row) => row.cpu)).toBe(true);
  });

  it("recovers onto a standstill, then refuses another recovery inside two seconds", () => {
    const session = RaceSession.create(setup);
    const id = players[0]!.playerId;
    expect(session.recover(id, "other-race", 0)).toEqual({
      ok: false,
      message: "Recovery works only while you are racing.",
    });
    expect(session.recover("cpu-1", "race-1", 0).ok).toBe(false);
    expect(session.recover(id, "race-1", 0)).toEqual({ ok: true });
    expect(session.race.drivers[0]).toMatchObject({
      speed: 0,
      lastRecoveryAt: 0,
    });
    expect(session.race.drivers[0]!.lap?.recoveries).toBe(1);
    session.input(id, gas(1), 2_500);
    expect(session.recover(id, "race-1", 2_500)).toEqual({ ok: true });
    expect(session.race.drivers[0]!.speed).toBe(0);
    expect(session.recover(id, "race-1", 3_000)).toEqual({
      ok: false,
      message: "Wait two seconds before recovering again.",
    });
  });

  it("retires a driver once, and a repeat of the same reason is a no-op", () => {
    const session = RaceSession.create(setup);
    const id = players[0]!.playerId;
    expect(session.retire(id, "other-race", 50)).toEqual({
      ok: false,
      message: "That race has already ended.",
    });
    expect(session.retire("p-nobody00", "race-1", 50)).toEqual({
      ok: false,
      message: "Only a driver in this race can retire.",
    });
    expect(session.retire(id, "race-1", 100, "retired")).toEqual({ ok: true });
    expect(session.race.drivers[0]).toMatchObject({
      status: "DNF",
      dnfReason: "retired",
    });
    expect(session.retire(id, "race-1", 200, "retired")).toEqual({ ok: true });
    expect(session.retire(id, "race-1", 300, "disconnected")).toEqual({
      ok: false,
      message: "Only a driver in this race can retire.",
    });
    expect(session.input(id, gas(1), 400)).toBe(false);
    const row = raceResults(session.race).find((result) => result.playerId === id);
    expect(row).toMatchObject({ dnfReason: "retired", timeMs: null });
  });

  it("drops a disconnected driver's throttle and ignores strangers", () => {
    const session = RaceSession.create(setup);
    const id = players[0]!.playerId;
    expect(session.input(id, gas(1), 0)).toBe(true);
    session.tick(0);
    expect(session.race.drivers[0]!.input.gas).toBe(true);
    session.setDisconnected("p-nobody00", true);
    session.setDisconnected(id, true);
    expect(session.race.drivers[0]).toMatchObject({
      disconnected: true,
      input: { gas: false, brake: false, drift: false, steer: 0 },
    });
    session.setDisconnected(id, false);
    expect(session.race.drivers[0]!.disconnected).toBe(false);
    session.input(id, gas(2), 400);
    session.tick(400);
    session.forget(id);
    expect(session.race.drivers[0]!.input.gas).toBe(false);
    session.retire(id, "race-1", 500);
    session.setDisconnected(id, true);
    expect(session.race.drivers[0]!.status).toBe("DNF");
  });

  it("does not jump the revision of a race that had already finished", () => {
    const finished = RaceSession.create(setup).end();
    const revision = finished.checkpointRevision;
    const restored = RaceSession.restore(finished);
    expect(restored.race.checkpointRevision).toBe(revision);
    expect(restored.race.ended).toBe(true);
  });

  it("strips a pose report from a live restored race and moves its revision on", () => {
    const stored = RaceSession.create(setup).race;
    const revision = stored.checkpointRevision ?? 0;
    (stored.drivers[1] as { reported?: unknown }).reported = { x: 1, z: 2 };
    const restored = RaceSession.restore(stored);
    expect(restored.race.drivers[1]).not.toHaveProperty("reported");
    expect(restored.race.checkpointRevision).toBe(revision + 16);
    expect(restored.view(null).finishDeadlineMs).toBeUndefined();
  });
});
