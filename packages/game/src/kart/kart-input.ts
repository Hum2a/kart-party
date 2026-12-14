import { createDrivingBody } from "./kart-driving.ts";
import type { KartInput } from "./kart-race-schema.ts";
import type { Driver } from "./kart-race-state.ts";

export function applyInput(
  driver: Driver,
  raceId: string,
  input: KartInput,
  elapsed: number,
  launches = false,
): boolean {
  if (
    driver.status !== "RACING" ||
    input.raceId !== raceId ||
    input.sequence <= driver.sequence
  )
    return false;
  driver.sequence = input.sequence;
  driver.input = {
    steer: input.steer,
    gas: input.gas,
    brake: input.brake,
    drift: input.drift,
  };
  driver.inputUntil = elapsed + 400;
  if (launches && input.gas && !driver.launch) launchKart(driver, elapsed);
  return true;
}

/**
 * The start: the room times each kart's first throttle against GO. Phones are
 * locked until the race opens, so nobody can hold the throttle through the
 * countdown; the windows allow for the phone hearing GO a little late.
 */
export const kartLaunchTuning = {
  perfectMs: 600,
  goodMs: 1200,
  /** Boost time and tier: Super for a perfect start, Mini for a good one. */
  perfect: { boostMs: 1000, level: 2 },
  good: { boostMs: 600, level: 1 },
} as const;
function launchKart(driver: Driver, elapsed: number) {
  const grade =
    elapsed <= kartLaunchTuning.perfectMs
      ? "perfect"
      : elapsed <= kartLaunchTuning.goodMs
        ? "good"
        : "late";
  driver.launch = grade;
  if (grade === "late") return;
  const { boostMs, level } = kartLaunchTuning[grade];
  driver.boostMs = Math.max(driver.boostMs, boostMs);
  driver.physics = {
    ...(driver.physics ?? createDrivingBody(driver.x, driver.z, driver.heading)),
    boostMs: Math.max(driver.physics?.boostMs ?? 0, boostMs),
    boostLevel: Math.max(driver.physics?.boostLevel ?? 0, level),
  };
}
