import { kartLimitMs, kartNeutral } from "./kart-race-schema.ts";
import { clearKartProjectiles } from "./kart-projectiles.ts";
import type { KartDnfReason } from "./kart-recap.ts";
import { selectNearbyNumbers } from "./kart-nearby.ts";
import type { Driver, KartRace } from "./kart-race-state.ts";

/** Guests decide when a race is over; CPU karts never hold it open. */
const decidingDrivers = (race: KartRace) => {
  const guests = race.drivers.filter((d) => !d.cpu);
  return guests.length ? guests : race.drivers;
};

export function stopDriver(driver: Driver, reason: KartDnfReason) {
  driver.status = "DNF";
  driver.dnfReason = reason;
  driver.speed = 0;
  driver.input = { ...kartNeutral };
  driver.driftMs = driver.boostMs = 0;
  driver.wasDrifting = false;
}

export function settleRace(race: KartRace, force = false): KartRace {
  if (
    force ||
    race.elapsedMs >= (race.timeLimitMs ?? kartLimitMs) ||
    decidingDrivers(race).every((d) => d.status !== "RACING")
  ) {
    race.ended = true;
    if (race.itemsWorld) race.itemsWorld = clearKartProjectiles(race.itemsWorld);
    if (race.itemRules?.version === 2) race.oils = [];
    const reason =
      race.endReason ??
      (race.elapsedMs >= (race.timeLimitMs ?? kartLimitMs)
        ? "time-limit"
        : force
          ? "host-ended"
          : decidingDrivers(race).every((driver) => driver.status === "FINISHED")
            ? "all-finished"
            : "race-ended");
    if (race.recapVersion === 1) race.endReason = reason;
    for (const d of race.drivers) {
      if (d.status === "RACING") {
        stopDriver(
          d,
          d.disconnected
            ? "disconnected"
            : reason === "all-finished"
              ? "race-ended"
              : reason,
        );
      }
      d.driftMs = d.boostMs = 0;
      d.wasDrifting = false;
    }
  }
  if (race.opponentsEnabled)
    race.nearbyNumbers = race.drivers.map((driver, index) =>
      selectNearbyNumbers(race.drivers, driver.playerId, race.nearbyNumbers?.[index]),
    );
  else race.nearbyNumbers = undefined;
  return race;
}

/** 0 for the leader, 1 for last, by whole-race progress among karts still racing. */
export function kartStanding(race: KartRace, driver: Driver): number {
  const racing = race.drivers.filter((d) => d.status === "RACING");
  if (racing.length < 2) return 0;
  const ahead =
    race.drivers.filter((d) => d.status === "FINISHED").length +
    racing.filter((d) => d !== driver && d.progress > driver.progress).length;
  return Math.min(1, ahead / (race.drivers.length - 1));
}

export function kartStandings(race: KartRace, points: number) {
  const sorted = [...race.drivers].sort((a, b) => {
    if (a.status === "FINISHED" && b.status !== "FINISHED") return -1;
    if (b.status === "FINISHED" && a.status !== "FINISHED") return 1;
    return a.status === "FINISHED"
      ? a.lapTimeMs! - b.lapTimeMs!
      : b.progress - a.progress;
  });
  const tied = (a: Driver, b: Driver) =>
    a.status === b.status &&
    a.lapTimeMs === b.lapTimeMs &&
    (a.status === "FINISHED" || a.progress === b.progress);
  // CPU karts take places on the track; points are shared by guest rank only.
  const guests = sorted.filter((d) => !d.cpu);
  const guestPlace = new Map<string, number>();
  guests.forEach((d, i) => {
    const previous = guests[i - 1];
    guestPlace.set(
      d.playerId,
      previous && tied(d, previous) ? guestPlace.get(previous.playerId)! : i + 1,
    );
  });
  let place = 1;
  return sorted.map((d, i) => {
    const previous = sorted[i - 1];
    if (previous && !tied(d, previous)) place = i + 1;
    return {
      playerId: d.playerId,
      name: d.name,
      timeMs: d.lapTimeMs,
      finished: d.status === "FINISHED",
      place,
      points:
        d.status === "FINISHED" && !d.cpu
          ? Math.round(
              (points * (guests.length - guestPlace.get(d.playerId)! + 1)) /
                guests.length,
            )
          : 0,
      ...(d.cpu ? { cpu: true as const } : {}),
    };
  });
}
