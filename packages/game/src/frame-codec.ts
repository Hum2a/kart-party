/**
 * Quantised, delta-compressed race frames (#98). Positions/headings/speeds
 * are rounded to the precision the renderer can actually show, and a delta
 * frame only carries drivers whose quantised pose changed. The room still
 * sends full views today; this codec is the measured, tested path for
 * shrinking them without touching the rulebook.
 */
export type FramePose = {
  playerId: string;
  x: number;
  z: number;
  heading: number;
  speed: number;
};
export type QuantisedPose = [string, number, number, number, number];

const q = (value: number, scale: number) => Math.round(value * scale);
export const quantisePose = (pose: FramePose): QuantisedPose => [
  pose.playerId,
  q(pose.x, 20),
  q(pose.z, 20),
  q(pose.heading, 200),
  q(pose.speed, 10),
];
export const dequantisePose = (pose: QuantisedPose): FramePose => ({
  playerId: pose[0],
  x: pose[1] / 20,
  z: pose[2] / 20,
  heading: pose[3] / 200,
  speed: pose[4] / 10,
});

export type FrameDelta = {
  /** Poses that changed since the previous frame, quantised. */
  changed: QuantisedPose[];
  /** Drivers present before and gone now. */
  removed: string[];
};

export function deltaFrame(
  previous: readonly FramePose[],
  next: readonly FramePose[],
): FrameDelta {
  const before = new Map(previous.map((pose) => [pose.playerId, quantisePose(pose)]));
  const changed: QuantisedPose[] = [];
  for (const pose of next) {
    const quantised = quantisePose(pose);
    const old = before.get(pose.playerId);
    if (!old || old.some((value, i) => value !== quantised[i])) changed.push(quantised);
    before.delete(pose.playerId);
  }
  return { changed, removed: [...before.keys()] };
}

export function applyFrameDelta(
  previous: readonly FramePose[],
  delta: FrameDelta,
): FramePose[] {
  const poses = new Map(previous.map((pose) => [pose.playerId, pose]));
  for (const id of delta.removed) poses.delete(id);
  for (const pose of delta.changed) poses.set(pose[0], dequantisePose(pose));
  return [...poses.values()];
}

/** Interpolation buffer tuning (#98): render this far behind the newest frame. */
export const interpolationBufferMs = (roundTripMs: number | undefined): number => {
  if (roundTripMs === undefined || !Number.isFinite(roundTripMs)) return 120;
  return Math.max(60, Math.min(260, 60 + roundTripMs / 2));
};

/** Connection quality words for the HUD (#101). */
export function connectionQuality(
  roundTripMs: number | undefined,
): "unknown" | "great" | "good" | "patchy" | "poor" {
  if (roundTripMs === undefined || !Number.isFinite(roundTripMs)) return "unknown";
  if (roundTripMs < 60) return "great";
  if (roundTripMs < 120) return "good";
  if (roundTripMs < 220) return "patchy";
  return "poor";
}
