import { kartLimitMs, kartNeutral, type KartInput } from "./kart-race-schema.ts";
import {
  clearKartProjectiles,
  createKartProjectiles,
  noteKartItemEvent,
  setKartProjectileSpawning,
  stepKartProjectiles,
} from "./kart-projectiles.ts";
import type { KartEndReason, KartRetirement } from "./kart-recap.ts";
import { appendKartContactHistory } from "./kart-contacts.ts";
import { createDrivingBody } from "./kart-driving.ts";
import { copyRace, type KartRace, type KartTimedInput } from "./kart-race-state.ts";
import { applyInput } from "./kart-input.ts";
import { settleRace, stopDriver } from "./kart-settle.ts";
import {
  applyUsePower,
  itemActors,
  itemContext,
  kartItemRefusal,
  resolveKartBumping,
} from "./kart-race-items.ts";
import { advanceDriver } from "./kart-step.ts";

export * from "./kart-race-schema.ts";
export type { KartCompletion, KartRace, KartTimedInput } from "./kart-race-state.ts";
export { createKartRace } from "./kart-grid.ts";
export { kartLaunchTuning } from "./kart-input.ts";
export { kartStandings } from "./kart-settle.ts";
export {
  configureKartItems,
  kartItemRefusal,
  resolveKartBumping,
} from "./kart-race-items.ts";
export { projectKartRace } from "./kart-projection.ts";

function expandedTimeline(
  next: KartRace,
  byPlayer: Map<string, KartTimedInput[]>,
  target: number,
) {
  if (!next.itemsWorld)
    throw new Error("Expanded items require their saved simulation state.");
  for (const pending of byPlayer.values())
    pending.sort(
      (a, b) => a.elapsed - b.elapsed || a.input.sequence - b.input.sequence,
    );
  const positions = new Map<string, number>();
  // A flush can carry fresh controls at exactly the persisted clock (for example
  // a use-item intent immediately after an input). Accept them without advancing time.
  if (target === next.elapsedMs)
    for (const driver of next.drivers)
      for (const event of byPlayer.get(driver.playerId) ?? [])
        applyInput(
          driver,
          next.raceId,
          event.input,
          event.elapsed,
          next.launchVersion === 1,
        );
  for (let from = next.elapsedMs; from < target;) {
    const end = Math.min(target, from + 20);
    const previous = new Map(
      next.drivers.map((driver) => [
        driver.playerId,
        { x: driver.x, z: driver.z, height: driver.physics?.height ?? 0 },
      ]),
    );
    for (const driver of next.drivers) {
      const pending = byPlayer.get(driver.playerId) ?? [];
      let index = positions.get(driver.playerId) ?? 0,
        cursor = from;
      while (index < pending.length && pending[index]!.elapsed <= end) {
        const event = pending[index++]!;
        if (
          event.input.raceId !== next.raceId ||
          event.input.sequence <= driver.sequence
        )
          continue;
        advanceDriver(
          driver,
          cursor,
          event.elapsed,
          next.physicsVersion,
          next.oils,
          next.courseEnabled,
          next.trackId,
          next,
        );
        cursor = event.elapsed;
        applyInput(
          driver,
          next.raceId,
          event.input,
          event.elapsed,
          next.launchVersion === 1,
        );
      }
      positions.set(driver.playerId, index);
      advanceDriver(
        driver,
        cursor,
        end,
        next.physicsVersion,
        next.oils,
        next.courseEnabled,
        next.trackId,
        next,
      );
    }
    resolveKartBumping(next);
    const actors = itemActors(next).map((actor) => ({
      ...actor,
      previous: previous.get(actor.playerId)!,
    }));
    const result = stepKartProjectiles(next.itemsWorld, actors, end, itemContext(next));
    next.itemsWorld = result.world;
    for (const actor of result.actors)
      next.drivers.find((driver) => driver.playerId === actor.playerId)!.power =
        actor.power;
    for (const hit of result.hits)
      if (hit.kind === "hit") {
        const driver = next.drivers.find((row) => row.playerId === hit.playerId)!;
        if (driver.physics) {
          driver.physics = {
            ...driver.physics,
            vx: driver.physics.vx * 0.35,
            vz: driver.physics.vz * 0.35,
            boostMs: 0,
            driftMs: 0,
            wasDrifting: false,
          };
          driver.speed =
            driver.physics.vx * Math.cos(driver.heading) +
            driver.physics.vz * Math.sin(driver.heading);
        }
        driver.boostMs = driver.driftMs = 0;
        driver.wasDrifting = false;
      }
    if (next.oils) next.oils = next.oils.filter((oil) => oil.expiresAt > end);
    from = end;
  }
  next.elapsedMs = target;
  return settleRace(next);
}

/** Replays persisted server-stamped input independently for each ghost kart.
 * One clone per tick; another driver's 10Hz inputs do not subdivide everyone's physics.
 * There is deliberately no browser timestamp or lap result in this interface.
 */
export function reduceKartTimeline(
  race: KartRace,
  events: readonly KartTimedInput[],
  elapsedMs: number,
): KartRace {
  if (race.ended || !Number.isFinite(elapsedMs)) return race;
  const target = Math.min(
    race.timeLimitMs ?? kartLimitMs,
    Math.max(race.elapsedMs, Math.floor(elapsedMs)),
  );
  const next = copyRace(race);
  const byPlayer = new Map<string, KartTimedInput[]>();
  for (const event of events) {
    if (
      !Number.isFinite(event.elapsed) ||
      event.elapsed < race.elapsedMs ||
      event.elapsed > target
    )
      continue;
    const pending = byPlayer.get(event.playerId) ?? [];
    pending.push(event);
    byPlayer.set(event.playerId, pending);
  }
  if (next.itemRules?.version === 2) return expandedTimeline(next, byPlayer, target);
  for (const driver of next.drivers) {
    let cursor = race.elapsedMs;
    const pending = byPlayer.get(driver.playerId) ?? [];
    pending.sort(
      (a, b) => a.elapsed - b.elapsed || a.input.sequence - b.input.sequence,
    );
    for (const event of pending) {
      if (event.input.raceId !== race.raceId || event.input.sequence <= driver.sequence)
        continue;
      advanceDriver(
        driver,
        cursor,
        event.elapsed,
        race.physicsVersion,
        race.powerUpVersion ? (race.oils ?? []) : undefined,
        race.courseEnabled,
        race.trackId,
        next,
      );
      cursor = event.elapsed;
      applyInput(
        driver,
        race.raceId,
        event.input,
        event.elapsed,
        race.launchVersion === 1,
      );
    }
    advanceDriver(
      driver,
      cursor,
      target,
      race.physicsVersion,
      race.powerUpVersion ? (race.oils ?? []) : undefined,
      race.courseEnabled,
      race.trackId,
      next,
    );
  }
  resolveKartBumping(next);
  next.elapsedMs = target;
  if (next.itemsWorld) next.itemsWorld.elapsedMs = target;
  if (next.oils) next.oils = next.oils.filter((o) => o.expiresAt > target);
  return settleRace(next);
}

/** Room reducer. The room owns timing, places and points; phones send intents only. */
export function reduceKart(
  race: KartRace,
  event:
    | { type: "input"; playerId: string; value: KartInput }
    | { type: "tick"; elapsedMs: number }
    | { type: "release" }
    | { type: "recover"; playerId: string }
    | { type: "retire"; playerId: string; reason: KartRetirement }
    | { type: "use-power"; playerId: string }
    | { type: "end"; reason?: KartEndReason }
    | { type: "items-spawning"; enabled: boolean }
    | { type: "clear-items" },
): KartRace {
  if (race.ended && event.type !== "clear-items" && event.type !== "items-spawning")
    return race;
  if (event.type === "tick") return reduceKartTimeline(race, [], event.elapsedMs);
  const next = copyRace(race);
  if (event.type === "retire") {
    const driver = next.drivers.find((row) => row.playerId === event.playerId);
    if (!driver || driver.cpu || driver.status !== "RACING") return race;
    stopDriver(driver, event.reason);
    return settleRace(next);
  }
  if (event.type === "end") {
    if (next.recapVersion === 1 && event.reason) next.endReason = event.reason;
    return settleRace(next, true);
  }
  if (event.type === "items-spawning" || event.type === "clear-items") {
    next.itemsWorld ??= { ...createKartProjectiles(), elapsedMs: race.elapsedMs };
    if (event.type === "items-spawning") {
      if (typeof event.enabled !== "boolean") throw new Error("Choose item spawning.");
      next.itemsWorld = setKartProjectileSpawning(next.itemsWorld, event.enabled);
      next.itemsWorld = noteKartItemEvent(next.itemsWorld, {
        kind: "spawning",
        atMs: race.elapsedMs,
        projectileId: "all",
      });
    } else {
      const hadProjectiles = next.itemsWorld.projectiles.length > 0;
      next.itemsWorld = clearKartProjectiles(next.itemsWorld);
      if (!hadProjectiles)
        next.itemsWorld = noteKartItemEvent(next.itemsWorld, {
          kind: "clear",
          atMs: race.elapsedMs,
          projectileId: "all",
        });
      next.oils = [];
    }
    return next;
  }
  if (event.type === "release") {
    for (const driver of next.drivers) {
      driver.input = { ...kartNeutral };
      driver.inputUntil = race.elapsedMs;
      driver.driftMs = 0;
      driver.wasDrifting = false;
      // A pause also ends any boost, including a start boost, so nobody
      // resumes with a head start.
      driver.boostMs = 0;
      if (driver.physics)
        driver.physics = {
          ...driver.physics,
          driftMs: 0,
          wasDrifting: false,
          boostMs: 0,
          boostLevel: 0,
        };
    }
    return next;
  }
  const driver = next.drivers.find((d) => d.playerId === event.playerId);
  if (event.type === "use-power") {
    if (!race.powerUpVersion || !driver || driver.status !== "RACING") return race;
    if (kartItemRefusal(race, event.playerId)) return race;
    return applyUsePower(next, driver, race.elapsedMs) ? next : race;
  }
  if (event.type === "recover") {
    if (
      !driver ||
      driver.status !== "RACING" ||
      race.elapsedMs - (driver.lastRecoveryAt ?? -2000) < 2000
    )
      return race;
    const safe = driver.lastSafe ?? {
      x: 42 + (((driver.number - 1) % 5) - 2) * 1.5,
      z: 0,
      heading: Math.PI / 2,
      angle: 0,
      distance: 0,
      checkpoint: 0,
      progress: 0,
    };
    if (driver.power)
      driver.power = { ...driver.power, turboUntil: 0, shieldUntil: 0, slowedUntil: 0 };
    Object.assign(driver, safe, {
      speed: 0,
      turn: 0,
      driftMs: 0,
      boostMs: 0,
      wasDrifting: false,
      input: { ...kartNeutral },
      inputUntil: race.elapsedMs,
      lastRecoveryAt: race.elapsedMs,
      physics: createDrivingBody(safe.x, safe.z, safe.heading),
    });
    if (next.recapVersion === 1)
      driver.lap = {
        crossingsMs: (driver.lap?.crossingsMs ?? []).slice(0, safe.checkpoint),
        recoveries: (driver.lap?.recoveries ?? 0) + 1,
      };
    if (next.contactVersion === 1)
      next.contactHistory = appendKartContactHistory(next.contactHistory, {
        eventId: next.elapsedMs * 100 + driver.number,
        atMs: next.elapsedMs,
        playerId: driver.playerId,
        number: driver.number,
        kind: "recovery",
        x: driver.x,
        z: driver.z,
        speed: 0,
      });
    return next;
  }
  return driver &&
    applyInput(
      driver,
      race.raceId,
      event.value,
      race.elapsedMs,
      race.launchVersion === 1,
    )
    ? next
    : race;
}
