import {
  createKartPowers, createKartProjectiles, launchKartProjectile,
  projectKartProjectiles, stepKartProjectiles, type KartProjectileActor, type KartProjectileContext,
} from "@kart-party/game";
import { describe, expect, it } from "vitest";
import { incomingItem, type ItemSnapshot } from "./incoming-item";

const driver = { x: 0, z: 0, heading: 0, speed: 0, height: 0 };
function snapshot(elapsedMs: number, x: number, z = 0): ItemSnapshot {
  return {
    raceId: "race",
    elapsedMs,
    items: [{ id: "item", kind: "tennis", createdAt: 0, x, z, height: 0 }],
  };
}

describe("incoming projectile warning", () => {
  it.each([100, 150, 200])("is shown before a hit with %i ms modelled RTT", (rtt) => {
    // 10 Hz authoritative movement snapshots and a symmetric deterministic
    // delivery queue. An authoritative hit is scripted for 1000 ms; this
    // measures what the player can see, not a new collision calculation.
    const arrival = Array.from({ length: 10 }, (_, i) => ({
      at: i * 100 + rtt / 2,
      snapshot: snapshot(i * 100, (1000 - i * 100) * 0.035),
    }));
    const index = arrival.findIndex(
      ({ snapshot: next }, i) =>
        i > 0 && incomingItem(arrival[i - 1]!.snapshot, next, driver) === "tennis",
    );
    expect(index).toBeGreaterThanOrEqual(0);
    expect(1000 - arrival[index]!.at).toBe(400 - rtt / 2);
  });

  it("does not warn when the projectile is leaving or will pass beside the driver", () => {
    expect(
      incomingItem(snapshot(600, 10), snapshot(700, 13.5), driver),
    ).toBeUndefined();
    expect(
      incomingItem(snapshot(600, 10, 4), snapshot(700, 6.5, 4), driver),
    ).toBeUndefined();
  });

  it("ignores stale and different-race samples", () => {
    expect(incomingItem(snapshot(100, 21), snapshot(700, 6.5), driver)).toBeUndefined();
    expect(
      incomingItem({ ...snapshot(600, 10), raceId: "old" }, snapshot(700, 6.5), driver),
    ).toBeUndefined();
  });
});


// Exercise the production collision rulebook, not a fabricated hit or miss.
// The steering path is a deterministic fixture, not a human reaction claim.
it.each([100, 150, 200])("preserves authoritative hit vs dodge at %i ms RTT", (rtt) => {
  const context: KartProjectileContext = { trackId: "party-ring-v1", walls: () => [] };
  const makeActor = (playerId: string, x: number, number: number): KartProjectileActor => ({
    playerId, x, number, status: "RACING", z: 0, heading: 0, height: 0,
    progress: number / 10, power: createKartPowers(),
  });

  function replay(dodge: boolean) {
    let actors: readonly KartProjectileActor[] = [makeActor("a", 0, 1), makeActor("b", 35, 2)];
    const launched = launchKartProjectile(createKartProjectiles(), "tennis", actors[0]!, actors, context);
    expect(launched.accepted).toBe(true);
    let world = launched.world;
    let warningAt: number | undefined;
    let previous: ItemSnapshot | undefined;
    const hits: number[] = [];

    for (let at = 20; at <= 1100; at += 20) {
      const target = actors[1]!;
      // 60 ms scripted reaction plus the one-way return to the server.
      const moveAfter = warningAt === undefined ? Infinity : warningAt + 60 + rtt / 2;
      const z = dodge ? Math.max(0, Math.min(4, (at - moveAfter) * 0.025)) : 0;
      const next = stepKartProjectiles(world, [actors[0]!, {
        ...target, z, previous: { x: target.x, z: target.z, height: target.height },
      }], at, context);
      world = next.world;
      actors = next.actors;
      hits.push(...next.hits.filter((hit) => hit.kind === "hit" && hit.playerId === "b").map((hit) => hit.atMs));

      if (at % 100 === 0) {
        const current = { raceId: "race", elapsedMs: at, items: projectKartProjectiles(world) };
        if (warningAt === undefined && previous &&
          incomingItem(previous, current, { ...driver, x: target.x, z: target.z }) === "tennis") {
          warningAt = at + rtt / 2;
        }
        previous = current;
      }
    }
    return { warningAt, hits, slowedUntil: actors[1]!.power.slowedUntil };
  }

  const held = replay(false);
  const dodged = replay(true);
  expect(held.hits).toHaveLength(1);
  expect(held.warningAt).toBeLessThan(held.hits[0]!);
  expect(held.slowedUntil).toBeGreaterThan(held.hits[0]!);
  expect(dodged.warningAt).toBe(held.warningAt);
  expect(dodged.hits).toEqual([]);
  expect(dodged.slowedUntil).toBe(0);
});
