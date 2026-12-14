import { polylineTrack, raceTrack } from "./kart-polyline-tracks.ts";
import { kartBodies, type KartBody, type KartWeather } from "./kart-bodies.ts";
import { polylineTrackLimitMs } from "./kart-route.ts";
import { createKartPowers } from "./kart-powers.ts";
import {
  kartLimitMs,
  kartMaxLimitMs,
  kartNeutral,
  kartTrackId,
  type KartLaps,
  type KartTrackId,
} from "./kart-race-schema.ts";
import { kartItemRulesSchema, type KartItemRules } from "./kart-item-rules.ts";
import { createKartProjectiles } from "./kart-projectiles.ts";
import { type KartHandling } from "./kart-handling.ts";
import {
  isKartCpuId,
  kartCpuMax,
  kartCpuNames,
  kartCpuPlayerId,
  kartCpuSkill,
  type KartCpuLevel,
} from "./kart-cpu.ts";
import { type KartSpeedClass } from "./kart-driving.ts";
import type { KartRace } from "./kart-race-state.ts";

export function createKartRace(
  raceId: string,
  players: readonly {
    playerId: string;
    name: string;
    points?: number;
    body?: KartBody;
  }[],
  options: {
    seedGrid?: boolean;
    trackId?: KartTrackId;
    handling?: KartHandling;
    speedClass?: KartSpeedClass;
    itemRules?: KartItemRules;
    laps?: KartLaps;
    /** CPU racers to add behind the guests (0–7). */
    cpu?: number;
    /** How quick the CPU racers are. */
    cpuLevel?: KartCpuLevel;
    /** A room race passes `kartOpenRaceMs` so it runs until everyone finishes. */
    timeLimitMs?: number;
    mirror?: boolean;
    weather?: KartWeather;
    bumping?: boolean;
  } = {},
): KartRace {
  const laps = options.laps ?? 1;
  if (![1, 2, 3, 4, 5].includes(laps))
    throw new Error("A race has between one and five laps.");
  const cpu = options.cpu ?? 0;
  if (!Number.isInteger(cpu) || cpu < 0 || cpu > kartCpuMax)
    throw new Error(`Choose between 0 and ${kartCpuMax} CPU racers.`);
  if (
    options.timeLimitMs !== undefined &&
    (!Number.isInteger(options.timeLimitMs) ||
      options.timeLimitMs <= 0 ||
      options.timeLimitMs > kartMaxLimitMs)
  )
    throw new Error(
      "A race window is a whole number of milliseconds up to fifteen minutes.",
    );
  if (players.length + cpu > 100)
    throw new Error("A race supports at most 100 karts, CPU racers included.");
  if (players.some((p) => isKartCpuId(p.playerId)))
    throw new Error("Guest ids cannot look like CPU racers.");
  if (
    players.length > 100 ||
    new Set(players.map((p) => p.playerId)).size !== players.length
  )
    throw new Error("A race supports at most 100 different players.");
  const guests: {
    playerId: string;
    name: string;
    points?: number;
    body?: KartBody;
    cpu?: true;
    skill?: number;
  }[] = options.seedGrid
    ? players
        .map((p, index) => ({ ...p, index }))
        .sort((a, b) => (b.points ?? 0) - (a.points ?? 0) || a.index - b.index)
    : [...players];
  // CPU racers start behind every guest.
  const roster = [
    ...guests,
    ...Array.from({ length: cpu }, (_, i) => ({
      playerId: kartCpuPlayerId(i),
      name: kartCpuNames[i]!,
      cpu: true as const,
      skill: kartCpuSkill(i, options.cpuLevel),
      body: kartBodies[i % kartBodies.length]!,
    })),
  ];
  const polyline = Boolean(polylineTrack(options.trackId));
  const seeded = options.seedGrid || polyline;
  return {
    raceId,
    trackId: options.trackId ?? kartTrackId,
    timeLimitMs:
      options.timeLimitMs ?? (polyline ? polylineTrackLimitMs : kartLimitMs) * laps,
    ...(laps > 1 ? { laps } : {}),
    physicsVersion: "arcade-v2",
    ...(options.handling ? { handling: options.handling } : {}),
    ...(options.speedClass && options.speedClass !== "100"
      ? { speedClass: options.speedClass }
      : {}),
    ...(options.mirror ? { mirror: true as const } : {}),
    ...(options.weather && options.weather !== "dry"
      ? { weather: options.weather }
      : {}),
    ...(options.bumping === false ? { bumping: false as const } : {}),
    contactVersion: 1,
    contactHistory: [],
    courseEnabled: polyline,
    courseHistory: [],
    powerUpVersion: 1,
    ...(options.itemRules
      ? { itemRules: kartItemRulesSchema.parse(options.itemRules) }
      : {}),
    itemsWorld: createKartProjectiles(),
    oils: [],
    elapsedMs: 0,
    ended: false,
    recapVersion: 1,
    drivers: roster.map((p, i) => ({
      playerId: p.playerId,
      name: p.name,
      ...(p.cpu ? { cpu: true as const, skill: p.skill } : {}),
      ...(p.body && p.body !== "balanced" ? { body: p.body } : {}),
      number: i + 1,
      ...(options.seedGrid ? { gridPosition: i + 1 } : {}),
      power: createKartPowers(),
      ...(seeded
        ? gridSlot(i, options.trackId ?? kartTrackId, options.mirror)
        : { x: 42 + ((i % 5) - 2) * 1.5, z: 0, heading: Math.PI / 2 }),
      ...(seeded
        ? {
            lastSafe: {
              ...gridSlot(i, options.trackId ?? kartTrackId, options.mirror),
              checkpoint: 0,
              progress: 0,
            },
          }
        : {}),
      speed: 0,
      progress: 0,
      checkpoint: 0,
      status: "RACING",
      lap: { crossingsMs: [], recoveries: 0 },
      lapTimeMs: null,
      sequence: -1,
      input: { ...kartNeutral },
      inputUntil: 0,
      turn: 0,
      angle: seeded
        ? gridSlot(i, options.trackId ?? kartTrackId, options.mirror).angle
        : 0,
      distance: seeded
        ? gridSlot(i, options.trackId ?? kartTrackId, options.mirror).distance
        : 0,
      driftMs: 0,
      boostMs: 0,
      wasDrifting: false,
    })),
  };
}

function gridSlot(i: number, track: KartTrackId, mirror?: boolean) {
  const behind = 1.5 + Math.floor(i / 5) * 3;
  const course = raceTrack(track, mirror);
  if (course) {
    const pose = course.lanePoint(-behind, ((i % 5) - 2) * 4);
    return {
      ...pose,
      angle: course.route.progress(pose.x, pose.z).along,
      distance: -behind,
    };
  }
  const angle = -behind / 42,
    radius = 42 + ((i % 5) - 2) * 2.5;
  return {
    x: Math.cos(angle) * radius,
    z: Math.sin(angle) * radius,
    heading: Math.PI / 2 + angle,
    angle,
    distance: angle,
  };
}
