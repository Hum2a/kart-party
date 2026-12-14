import { describe, expect, it } from "vitest";
import { RaceSession, kartTickMs } from "@kart-party/game";

const me = "p-device001";

describe("prediction seed", () => {
  it("seeds the phone with its own kart and a rising revision", () => {
    const session = RaceSession.create({
      raceId: "seed",
      players: [{ playerId: me, name: "Phone" }],
      trackId: "party-ring-v1",
      laps: 1,
      cpu: 1,
      items: "off",
    });
    session.tick(kartTickMs);
    const first = session.view(me).rollback!;
    session.tick(kartTickMs * 2);
    const second = session.view(me).rollback!;
    expect(second.revision).toBeGreaterThan(first.revision);
    expect(second.lap.done).toBe(0);
    // Watchers and CPU karts get no seed.
    expect(session.view(null).rollback).toBeUndefined();
    expect(session.view("cpu-1").rollback).toBeUndefined();
    // A race loaded from storage jumps past revisions phones may already have seen.
    const restored = RaceSession.restore(structuredClone(session.race));
    expect(restored.view(me).rollback!.revision).toBeGreaterThan(second.revision + 1);
  });
});
