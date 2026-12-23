import {
  createKartPowers,
  createKartProjectiles,
  launchKartProjectile,
  projectKartProjectiles,
  stepKartProjectiles,
  type KartProjectileActor,
  type KartProjectileContext,
  createDrivingBody,
  createKartRace,
  projectKartRace,
  reduceKart,
  type KartRaceView,
} from "@kart-party/game";
import { describe, expect, it } from "vitest";
import { incomingItem, type ItemSnapshot } from "./incoming-item";
import { createSelfPrediction } from "./self-prediction";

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
    expect(1000 - arrival[index]!.at).toBe(600 - rtt / 2);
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
  const makeActor = (
    playerId: string,
    x: number,
    number: number,
  ): KartProjectileActor => ({
    playerId,
    x,
    number,
    status: "RACING",
    z: 0,
    heading: 0,
    height: 0,
    progress: number / 10,
    power: createKartPowers(),
  });

  function replay(dodge: boolean) {
    let actors: readonly KartProjectileActor[] = [
      makeActor("a", 0, 1),
      makeActor("b", 35, 2),
    ];
    const launched = launchKartProjectile(
      createKartProjectiles(),
      "tennis",
      actors[0]!,
      actors,
      context,
    );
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
      const next = stepKartProjectiles(
        world,
        [
          actors[0]!,
          {
            ...target,
            z,
            previous: { x: target.x, z: target.z, height: target.height },
          },
        ],
        at,
        context,
      );
      world = next.world;
      actors = next.actors;
      hits.push(
        ...next.hits
          .filter((hit) => hit.kind === "hit" && hit.playerId === "b")
          .map((hit) => hit.atMs),
      );

      if (at % 100 === 0) {
        const current = {
          raceId: "race",
          elapsedMs: at,
          items: projectKartProjectiles(world),
        };
        if (
          warningAt === undefined &&
          previous &&
          incomingItem(previous, current, { ...driver, x: target.x, z: target.z }) ===
            "tennis"
        ) {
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

// Replay the actual room reducer and the client predictor across two
// independent deterministic one-way delivery queues, not assigned coordinates.
it.each([100, 150, 200])(
  "delivers the same authoritative outcome to the client at %i ms RTT",
  (rtt) => {
    const oneWay = rtt / 2;
    const gas = { steer: 0, gas: true, brake: false, drift: false };
    const idle = { ...gas, gas: false };

    function replay(dodgeAt: number) {
      let room = createKartRace(
        "replay",
        [
          { playerId: "a", name: "Attacker" },
          { playerId: "b", name: "Target" },
        ],
        { itemRules: { version: 2, allowed: ["tennis"] }, bumping: false },
      );
      const [attacker, target] = room.drivers;
      Object.assign(attacker!, {
        x: 40,
        z: -24,
        heading: Math.PI / 2,
        physics: createDrivingBody(40, -24, Math.PI / 2),
      });
      Object.assign(target!, {
        x: 40,
        z: 20,
        heading: 0,
        physics: createDrivingBody(40, 20, 0),
      });
      attacker!.power!.item = "tennis";
      room = reduceKart(room, { type: "use-power", playerId: "a" });
      expect(room.itemsWorld!.projectiles).toHaveLength(1);

      const client = createSelfPrediction();
      client.input(idle, 0);
      client.server(projectKartRace(room, "b", 0), 0, rtt);
      const snapshots: { arrives: number; view: KartRaceView }[] = [];
      let last: ItemSnapshot | undefined;
      let warningAt: number | undefined;
      let deliveredHitAt: number | undefined;
      let hitAt: number | undefined;
      let clientXAtHit: number | undefined;
      let roomXAtHit: number | undefined;
      let sequence = 0;

      for (let now = 10; now <= 1600; now += 10) {
        if (now >= dodgeAt) client.input(gas, now);
        if (
          now >= dodgeAt + oneWay &&
          (now - Math.ceil((dodgeAt + oneWay) / 10) * 10) % 100 === 0
        ) {
          room = reduceKart(room, {
            type: "input",
            playerId: "b",
            value: { ...gas, raceId: room.raceId, sequence: ++sequence },
          });
        }
        room = reduceKart(room, { type: "tick", elapsedMs: now });
        if (now % 100 === 0)
          snapshots.push({
            arrives: now + oneWay,
            view: projectKartRace(room, "b", 0),
          });
        while (snapshots[0] && snapshots[0].arrives <= now) {
          const { view } = snapshots.shift()!;
          const self = view.participants.find((p) => p.playerId === "b")!;
          client.server(view, now, rtt);
          expect(view.presentation?.version).toBe(3);
          if (view.presentation?.version !== 3)
            throw Error("missing item presentation");
          const current = {
            raceId: view.raceId,
            elapsedMs: view.elapsedMs,
            items: view.presentation.items.projectiles,
          };
          if (warningAt === undefined && last && incomingItem(last, current, self))
            warningAt = now;
          last = current;
          if (
            deliveredHitAt === undefined &&
            view.presentation.items.hits?.some(
              (event) => event.kind === "hit" && event.target === "b",
            )
          )
            deliveredHitAt = now;
        }
        const pose = client.pose(now)!;
        if (
          hitAt === undefined &&
          room.itemsWorld!.history.some(
            (event) => event.kind === "hit" && event.playerId === "b",
          )
        ) {
          hitAt = now;
          clientXAtHit = pose.x;
          roomXAtHit = room.drivers[1]!.x;
        }
      }
      return {
        hitAt,
        deliveredHitAt,
        warningAt,
        clientXAtHit,
        roomXAtHit,
        slowedUntil: room.drivers[1]!.power!.slowedUntil,
      };
    }

    const held = replay(Infinity);
    const earlyDodge = replay(10);
    const lateDodge = replay(350);
    expect(held.hitAt).toBeDefined();
    expect(held.warningAt).toBeLessThanOrEqual(held.hitAt! - 450);
    expect(held.deliveredHitAt).toBeGreaterThanOrEqual(held.hitAt! + oneWay);
    expect(earlyDodge.hitAt).toBeUndefined();
    expect(earlyDodge.deliveredHitAt).toBeUndefined();
    expect(earlyDodge.slowedUntil).toBe(0);
    expect(lateDodge.hitAt).toBeDefined();
    // On this straight line the projectile collision radius is 1.6 m.
    // The predictor looks clear but the room still sees an intersection.
    expect(lateDodge.clientXAtHit! - 40).toBeGreaterThan(1.6);
    expect(lateDodge.roomXAtHit! - 40).toBeLessThan(1.6);
    expect(lateDodge.slowedUntil).toBeGreaterThan(lateDodge.hitAt!);
    expect(lateDodge.deliveredHitAt).toBeGreaterThanOrEqual(lateDodge.hitAt! + oneWay);
  },
);
