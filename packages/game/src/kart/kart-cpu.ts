/**
 * CPU racers: karts the room drives itself, so a small party still gets a
 * full grid. Each one follows the course's own route by aiming at a point a
 * little ahead of it, lifts off for tight bends, drifts through bends it can
 * charge a boost on, aims for boost pads, takes shortcuts when boosted, and
 * holds a personal top speed (its skill). Pure and deterministic: the same
 * race replays identically. CPU karts take places on the track but never score.
 */
import type { KartControls, KartTrackId } from "./kart-race-schema.ts";
import { polylineTrack, raceTrack } from "./kart-polyline-tracks.ts";
import type { KartItem } from "./kart-powers.ts";

export const kartCpuMax = 7;
export const kartCpuNames = [
  "CPU Turbo Tess",
  "CPU Drift Dev",
  "CPU Mini Max",
  "CPU Bonnie Boost",
  "CPU Captain Kerb",
  "CPU Lappy",
  "CPU Ziggy Zoom",
] as const;

export const kartCpuLevels = ["easy", "normal", "hard"] as const;
export type KartCpuLevel = (typeof kartCpuLevels)[number];
/** How each level scales a CPU racer's personal pace. Hard karts take every straight flat out. */
const levelScale: Record<KartCpuLevel, number> = { easy: 0.82, normal: 1, hard: 1.12 };

/** Spread from steady to sharp, so the CPU field strings out like a real race. */
export function kartCpuSkill(index: number, level: KartCpuLevel = "normal"): number {
  const base = [0.84, 0.95, 0.88, 0.92, 0.8, 0.9, 0.86][index % 7]!;
  return Math.round(base * levelScale[level] * 1000) / 1000;
}

export const kartCpuPlayerId = (index: number) => `cpu-${index + 1}`;
export const isKartCpuId = (playerId: string) => /^cpu-\d+$/.test(playerId);

/**
 * Who each CPU is (#37). Traits are plain numbers the driving and item code
 * read: line is metres of lateral offset from the centreline (negative cuts
 * inside), aggression and risk run 0..1, mistakes scales the steering wobble.
 */
export type KartCpuPersonality = {
  name: (typeof kartCpuNames)[number];
  bio: string;
  trait: string;
  line: number;
  aggression: number;
  itemStyle: "eager" | "patient" | "defensive";
  shortcutRisk: number;
  mistakeRate: number;
  driftLove: number;
};
export const kartCpuPersonalities: readonly KartCpuPersonality[] = [
  {
    name: "CPU Turbo Tess",
    bio: "Lives for the boost pads and apologises to nobody.",
    trait: "Boost hunter",
    line: 0,
    aggression: 0.8,
    itemStyle: "eager",
    shortcutRisk: 0.7,
    mistakeRate: 0.6,
    driftLove: 0.6,
  },
  {
    name: "CPU Drift Dev",
    bio: "Would drift down the shops if the pavement allowed it.",
    trait: "Drift devotee",
    line: -1.5,
    aggression: 0.6,
    itemStyle: "patient",
    shortcutRisk: 0.5,
    mistakeRate: 0.5,
    driftLove: 1,
  },
  {
    name: "CPU Mini Max",
    bio: "Small kart, enormous confidence, occasional kerb.",
    trait: "Inside-line optimist",
    line: -2.5,
    aggression: 0.9,
    itemStyle: "eager",
    shortcutRisk: 0.9,
    mistakeRate: 1.2,
    driftLove: 0.7,
  },
  {
    name: "CPU Bonnie Boost",
    bio: "Cheerful, tidy, and quietly very hard to pass.",
    trait: "Tidy racer",
    line: 1,
    aggression: 0.5,
    itemStyle: "defensive",
    shortcutRisk: 0.3,
    mistakeRate: 0.3,
    driftLove: 0.5,
  },
  {
    name: "CPU Captain Kerb",
    bio: "Sails the wide line and defends it like a harbour.",
    trait: "Wide-line defender",
    line: 2.5,
    aggression: 0.4,
    itemStyle: "defensive",
    shortcutRisk: 0.2,
    mistakeRate: 0.4,
    driftLove: 0.3,
  },
  {
    name: "CPU Lappy",
    bio: "Metronome pace, lap after lap after lap.",
    trait: "Metronome",
    line: 0,
    aggression: 0.5,
    itemStyle: "patient",
    shortcutRisk: 0.4,
    mistakeRate: 0.2,
    driftLove: 0.5,
  },
  {
    name: "CPU Ziggy Zoom",
    bio: "Zigs where others zag, mostly on purpose.",
    trait: "Wildcard",
    line: 1.5,
    aggression: 0.7,
    itemStyle: "eager",
    shortcutRisk: 0.8,
    mistakeRate: 1,
    driftLove: 0.8,
  },
];
export const kartCpuPersonality = (index: number): KartCpuPersonality =>
  kartCpuPersonalities[((index % 7) + 7) % 7]!;

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const ringRadius = 42;

/** Deterministic 0..1 hash of small integers, for seeded CPU decisions. */
export function cpuHash(...values: number[]): number {
  let hash = 2166136261;
  for (const value of values) {
    hash ^= Math.floor(value) & 0xffffffff;
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 100_000) / 100_000;
}

export type KartCpuState = {
  /** A boost is already running (drift, pad or item), so gravel pays off. */
  boosting?: boolean;
  /** Current lap, so shortcut choices vary lap to lap but stay seeded. */
  lap?: number;
  mirror?: boolean;
};

/** Where this kart should aim: a point on the route `ahead` metres on. */
function aimPoint(
  trackId: KartTrackId,
  x: number,
  z: number,
  ahead: number,
  personality: KartCpuPersonality,
  state: KartCpuState,
  index: number,
) {
  const track = raceTrack(trackId, state.mirror);
  const route = track?.route;
  if (route && track) {
    const along = route.progress(x, z).along;
    // Shortcut or alternate route (#36): only when boosted (gravel bogs an
    // unboosted kart), only near the junction, and only as often as this
    // personality's risk appetite and the seeded lap roll allow. Once on the
    // branch, aim along it until it rejoins.
    for (const branch of track.branches) {
      const lapLength = route.lapLength;
      const toStart = (branch.fromAlong - along + lapLength) % lapLength;
      const onBranch =
        branch.points.some(
          ([bx, bz]) => Math.hypot(bx - x, bz - z) < branch.halfWidth + 6,
        ) && track.surfaceAt(x, z) !== "road";
      const wantsBranch =
        onBranch ||
        (state.boosting &&
          toStart < 70 &&
          cpuHash(index + 1, state.lap ?? 1, branch.fromAlong) <
            personality.shortcutRisk);
      if (!wantsBranch) continue;
      // Aim at the branch point a little ahead of the nearest one.
      let nearest = 0;
      let nearestDistance = Infinity;
      branch.points.forEach(([bx, bz], i) => {
        const distance = Math.hypot(bx - x, bz - z);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = i;
        }
      });
      const target = branch.points[Math.min(branch.points.length - 1, nearest + 1)]!;
      // Near the end of the branch, hand back to the main route.
      if (nearest < branch.points.length - 1)
        return { x: target[0], z: target[1], branch: true };
    }
    // Boost pads (#34): bend the aim towards a pad coming up on the route.
    for (const feature of track.course) {
      if (feature.kind !== "boost") continue;
      const featureAlong = route.progress(feature.x, feature.z).along;
      const toFeature = (featureAlong - along + route.lapLength) % route.lapLength;
      if (toFeature > 4 && toFeature < ahead + 26)
        return { x: feature.x, z: feature.z, branch: false };
    }
    const pose = route.point(along + ahead);
    return {
      x: pose.x - Math.sin(pose.heading) * personality.line,
      z: pose.z + Math.cos(pose.heading) * personality.line,
      branch: false,
    };
  }
  // The legacy ring runs anticlockwise round a 42 m centre line.
  const angle = Math.atan2(z, x) + ahead / ringRadius;
  const radius = ringRadius + personality.line;
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, branch: false };
}

export function kartCpuInput(
  kart: { x: number; z: number; heading: number; speed: number },
  trackId: KartTrackId,
  skill: number,
  elapsedMs: number,
  index: number,
  /** The race's engine class factor; CPU pace scales with the class. */
  speedFactor = 1,
  state: KartCpuState = {},
): KartControls {
  const personality = kartCpuPersonality(index);
  const ring = !polylineTrack(trackId);
  const top = (ring ? 12 : 30) * skill * speedFactor;
  const speed = Number.isFinite(kart.speed) ? kart.speed : 0;
  const target = aimPoint(
    trackId,
    kart.x,
    kart.z,
    (ring ? 6 : 9) + Math.max(0, speed) * 0.55,
    personality,
    state,
    index,
  );
  const error = wrap(Math.atan2(target.z - kart.z, target.x - kart.x) - kart.heading);
  // A small personal wobble so CPU karts do not drive in a perfect line.
  const wobble =
    Math.sin(elapsedMs / 650 + index * 1.7) *
    0.06 *
    Math.max(0, 1.1 - skill) *
    personality.mistakeRate;
  const steer = Math.max(-1, Math.min(1, error * 2.4 + wobble));
  const sharp = Math.abs(error);
  // Drift (#34): charge through a real bend at speed, release as it opens.
  // Skill and personality set how keen they are; the stateless threshold
  // means the release (and its boost) happens exactly when the bend eases.
  const driftThreshold =
    0.62 - 0.3 * personality.driftLove - 0.12 * Math.max(0, skill - 0.8);
  const drift =
    !target.branch &&
    sharp > driftThreshold &&
    sharp < 1.05 &&
    speed > top * 0.45 &&
    Math.abs(steer) > 0.35;
  return {
    steer: Number.isFinite(steer) ? Math.round(steer * 100) / 100 : 0,
    // Lift for a tight bend or at its own top speed; brake only when badly off line.
    // A drifting CPU keeps the throttle down: that is what charges the boost.
    gas: drift || (speed < top && !(sharp > 0.55 && speed > top * 0.55)),
    brake: !drift && sharp > 1.1 && speed > top * 0.4,
    drift,
  };
}

/**
 * Whether a CPU uses the item it is holding right now (#35). Simple, readable
 * rules per item, with a seeded per-second roll so Easy CPUs (lower skill)
 * hesitate longer than Hard ones and personalities show through.
 */
export function cpuShouldUseItem(args: {
  item: KartItem;
  skill: number;
  index: number;
  elapsedMs: number;
  collections: number;
  /** Nearest rival ahead / behind in metres, or undefined when nobody is there. */
  aheadM?: number;
  behindM?: number;
  /** Heading error to the route: small means a straight. */
  bendSharpness: number;
  speed: number;
}): boolean {
  const personality = kartCpuPersonality(args.index);
  const eagerness =
    personality.itemStyle === "eager"
      ? 1.3
      : personality.itemStyle === "patient"
        ? 0.7
        : 0.9;
  // One seeded decision a second; skill is the throttle on frequency.
  const roll = cpuHash(
    args.index + 1,
    Math.floor(args.elapsedMs / 1000),
    args.collections,
    args.item.length,
  );
  const chance = Math.max(0.05, Math.min(0.95, (args.skill - 0.55) * eagerness));
  if (roll > chance) return false;
  switch (args.item) {
    case "turbo":
    case "treat":
      return args.bendSharpness < 0.25 && args.speed > 8;
    case "shield":
      return personality.itemStyle === "defensive"
        ? args.behindM !== undefined && args.behindM < 45
        : args.behindM !== undefined && args.behindM < 25;
    case "oil":
      return args.behindM !== undefined && args.behindM < 30;
    case "tennis":
    case "bomb":
      return (
        (args.aheadM !== undefined && args.aheadM < 55) ||
        (args.behindM !== undefined && args.behindM < 20)
      );
    case "homing":
      return args.aheadM !== undefined && args.aheadM < 90;
    case "magnet":
      return args.speed > 8;
    case "gust":
      return args.behindM !== undefined && args.behindM < 18;
  }
}
