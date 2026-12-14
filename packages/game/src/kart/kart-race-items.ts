import { raceTrack } from "./kart-polyline-tracks.ts";
import { kartBodyStats } from "./kart-bodies.ts";
import { applyKartItemHit, createKartPowers, useKartPower } from "./kart-powers.ts";
import { kartTrackId } from "./kart-race-schema.ts";
import { kartItemRulesSchema } from "./kart-item-rules.ts";
import {
  createKartProjectiles,
  launchKartProjectile,
  noteKartItemEvent,
} from "./kart-projectiles.ts";
import { selectKartTarget } from "./kart-targeting.ts";
import {
  copyRace,
  nearbyRingWalls,
  type Driver,
  type KartRace,
} from "./kart-race-state.ts";

export function itemActors(race: KartRace) {
  return race.drivers.map((driver) => ({
    playerId: driver.playerId,
    number: driver.number,
    status: driver.status,
    progress: driver.progress,
    x: driver.x,
    z: driver.z,
    heading: driver.heading,
    height: driver.physics?.height ?? 0,
    power: driver.power ?? createKartPowers(),
  }));
}
export function itemContext(race: KartRace) {
  return {
    trackId: race.trackId ?? kartTrackId,
    walls: raceTrack(race.trackId, race.mirror)?.nearbyWalls ?? nearbyRingWalls,
  };
}
export function configureKartItems(race: KartRace, value: unknown): KartRace {
  const rules = kartItemRulesSchema.parse(value);
  if (race.ended || race.elapsedMs > 0)
    throw new Error("Choose item rules before the race starts.");
  const next = copyRace(race);
  next.itemRules = rules;
  next.itemsWorld ??= createKartProjectiles();
  return next;
}
export function kartItemRefusal(race: KartRace, playerId: string): string | undefined {
  const driver = race.drivers.find((row) => row.playerId === playerId),
    item = driver?.power?.item;
  if (race.ended || driver?.status !== "RACING")
    return "This race has ended for your kart.";
  if (!item) return "Drive through an item box first.";
  const hazard =
    item === "oil" || item === "tennis" || item === "bomb" || item === "homing";
  if (hazard && race.itemsWorld?.spawning === false)
    return "The host has paused new track hazards. Your item is kept.";
  if (race.itemRules?.version === 2 && item === "oil" && (race.oils?.length ?? 0) >= 64)
    return "The oil pool is full. Your item is kept.";
  if (
    race.itemRules?.version === 2 &&
    (item === "tennis" || item === "bomb" || item === "homing")
  ) {
    const actors = itemActors(race),
      owner = actors.find((row) => row.playerId === playerId)!;
    if (item === "homing" && !selectKartTarget(owner, actors)) return undefined;
    const result = launchKartProjectile(
      race.itemsWorld!,
      item,
      owner,
      actors,
      itemContext(race),
    );
    if (!result.accepted)
      return result.reason === "capacity"
        ? "The projectile pool is full. Your item is kept."
        : "A barrier blocks this launch. Your item is kept.";
  }
  return undefined;
}

/**
 * Kart-to-kart bumping (#41): overlapping karts push apart, heavier bodies
 * move less. Deterministic, no spin-outs, never through walls by more than
 * the overlap it resolves. Hosts can turn it off per race.
 */
export function resolveKartBumping(race: KartRace): void {
  if (race.bumping === false) return;
  const racers = race.drivers.filter((d) => d.status === "RACING");
  for (let i = 0; i < racers.length; i++)
    for (let j = i + 1; j < racers.length; j++) {
      const a = racers[i]!,
        b = racers[j]!;
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const distance = Math.hypot(dx, dz);
      const minDistance = 1.7;
      if (distance >= minDistance || distance === 0) continue;
      const overlap = minDistance - distance;
      const wa = kartBodyStats[a.body ?? "balanced"].weight;
      const wb = kartBodyStats[b.body ?? "balanced"].weight;
      const shareA = wb / (wa + wb),
        shareB = wa / (wa + wb);
      const nx = dx / distance,
        nz = dz / distance;
      for (const [driver, share, sign] of [
        [a, shareA, -1],
        [b, shareB, 1],
      ] as const) {
        driver.x += nx * overlap * share * sign;
        driver.z += nz * overlap * share * sign;
        if (driver.physics) {
          driver.physics = { ...driver.physics, x: driver.x, z: driver.z };
        }
      }
    }
}

/**
 * Use the item a driver is holding, mutating the (already copied) race.
 * Shared by human intents and CPU decisions so both follow identical rules.
 * Returns false when the item cannot be used right now.
 */
export function applyUsePower(
  race: KartRace,
  driver: Driver,
  elapsedMs: number,
): boolean {
  const item = driver.power?.item;
  if (!item || driver.status !== "RACING") return false;
  if (
    race.itemRules?.version === 2 &&
    (item === "tennis" || item === "bomb" || item === "homing")
  ) {
    if (!race.itemsWorld) return false;
    const actors = itemActors(race),
      owner = actors.find((row) => row.playerId === driver.playerId)!;
    if (item === "homing" && !selectKartTarget(owner, actors)) {
      driver.power = useKartPower(
        { ...owner.power, item: "treat" },
        driver.playerId,
        driver,
        elapsedMs,
      )!.powers;
      race.itemsWorld = noteKartItemEvent(race.itemsWorld, {
        kind: "use",
        item,
        playerId: driver.playerId,
        atMs: elapsedMs,
        projectileId: "all",
      });
      return true;
    }
    const launched = launchKartProjectile(
      race.itemsWorld,
      item,
      owner,
      actors,
      itemContext(race),
    );
    if (!launched.accepted) return false;
    race.itemsWorld = launched.world;
    driver.power = { ...owner.power, item: null };
    return true;
  }
  const used = useKartPower(
    driver.power ?? createKartPowers(),
    driver.playerId,
    driver,
    elapsedMs,
  );
  if (!used) return false;
  driver.power = used.powers;
  if (item === "gust") {
    // A gust shoves rivals close behind; shields and post-hit grace apply.
    for (const rival of race.drivers) {
      if (rival === driver || rival.status !== "RACING" || !rival.power) continue;
      const dx = rival.x - driver.x,
        dz = rival.z - driver.z;
      const behind = -(dx * Math.cos(driver.heading) + dz * Math.sin(driver.heading));
      if (behind > 0 && behind < 14 && Math.hypot(dx, dz) < 16)
        rival.power = applyKartItemHit(rival.power, elapsedMs).powers;
    }
  }
  if (used.oil) race.oils = [...(race.oils ?? []), used.oil].slice(-64);
  if (race.itemsWorld)
    race.itemsWorld = noteKartItemEvent(race.itemsWorld, {
      kind: "use",
      item,
      playerId: driver.playerId,
      atMs: elapsedMs,
      projectileId: "all",
    });
  return true;
}
