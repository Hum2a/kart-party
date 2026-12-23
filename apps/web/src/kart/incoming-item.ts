import type { KartProjectilePose, KartRaceView } from "@kart-party/game";

type Driver = KartRaceView["participants"][number];
export type ItemSnapshot = {
  raceId: string;
  elapsedMs: number;
  items: readonly KartProjectilePose[];
};
// Allow enough lead for a 200 ms round trip and the next 100 ms room frame.
// This remains an advisory straight-line estimate, not a collision verdict.
const LOOKAHEAD_SECONDS = 0.65;
const WARNING_RADIUS = 2;

/** Cosmetic only. Compare two server poses; never simulate bounces, award hits,
 * change input or modify the room's collision rules. */
export function incomingItem(
  previous: ItemSnapshot,
  current: ItemSnapshot,
  self: Pick<Driver, "x" | "z" | "heading" | "speed" | "height">,
): "homing" | "tennis" | undefined {
  const gap = current.elapsedMs - previous.elapsedMs;
  if (previous.raceId !== current.raceId || gap <= 0 || gap > 300) return;
  const before = new Map(previous.items.map((item) => [item.id, item]));
  let soonest = LOOKAHEAD_SECONDS;
  let warning: "homing" | "tennis" | undefined;
  for (const item of current.items) {
    const old = before.get(item.id);
    if (item.kind === "bomb" || !old || old.kind !== item.kind) continue;
    if (Math.abs(item.height - (self.height ?? 0)) > WARNING_RADIUS) continue;
    const x = item.x - self.x;
    const z = item.z - self.z;
    const vx = ((item.x - old.x) * 1000) / gap - Math.cos(self.heading) * self.speed;
    const vz = ((item.z - old.z) * 1000) / gap - Math.sin(self.heading) * self.speed;
    const speedSquared = vx * vx + vz * vz;
    if (speedSquared < 1) continue;
    const closest = -(x * vx + z * vz) / speedSquared;
    if (closest <= 0 || closest - soonest > 1e-9) continue;
    if (Math.hypot(x + vx * closest, z + vz * closest) > WARNING_RADIUS) continue;
    soonest = closest;
    warning = item.kind;
  }
  return warning;
}
