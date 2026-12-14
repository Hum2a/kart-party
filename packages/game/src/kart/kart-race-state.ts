import { type KartSettings, type KartSettingHistory } from "./kart-settings.ts";
import { type KartWeather } from "./kart-bodies.ts";
import {
  type KartControls,
  type KartDriver,
  type KartInput,
  type KartLookHistory,
  type KartLookName,
  type KartLaps,
  type KartTrackId,
} from "./kart-race-schema.ts";
import { type KartItemRules } from "./kart-item-rules.ts";
import { copyKartProjectiles, type KartProjectileWorld } from "./kart-projectiles.ts";
import { type KartHandling } from "./kart-handling.ts";
import { type KartEndReason } from "./kart-recap.ts";
import {
  type KartContactHistoryEntry,
  type KartContactEvent,
} from "./kart-contacts.ts";
import { type KartPowers, type OilSlick } from "./kart-powers.ts";
import { type KartStageMode } from "./kart-spectator.ts";
import {
  indexWalls,
  ringWalls,
  type DrivingBody,
  type KartSpeedClass,
} from "./kart-driving.ts";

/** Wall index for the original ring course, shared by stepping and items. */
export const nearbyRingWalls = indexWalls(ringWalls);

export type KartCompletion = {
  playerId: string;
  lapTimeMs: number | null;
  status: "FINISHED" | "DNF";
};

// The public lap number, lap times and slipstream are derived in projection;
// `lap` here is the stored recap record.
export type Driver = Omit<
  KartDriver,
  | "driftCharge"
  | "boostRemainingMs"
  | "drifting"
  | "wrongWay"
  | "lap"
  | "lapsMs"
  | "slipstream"
  | "launch"
> & {
  sequence: number;
  input: KartControls;
  inputUntil: number;
  turn: number;
  angle: number;
  distance: number;
  driftMs: number;
  boostMs: number;
  wasDrifting: boolean;
  power?: KartPowers;
  physics?: DrivingBody;
  lastSafe?: {
    x: number;
    z: number;
    heading: number;
    angle: number;
    distance: number;
    checkpoint: number;
    progress: number;
  };
  lastRecoveryAt?: number;
  lastImpact?: KartContactEvent;
  disconnected?: boolean;
  lap?: { crossingsMs: (number | null)[]; recoveries: number };
  /** Multi-lap races: laps already completed, and the race time each ended. */
  lapsDone?: number;
  lapTimes?: number[];
  /** Slipstream: draft charge and the remaining reduced-drag time. */
  draftMs?: number;
  slipstreamMs?: number;
  /** CPU racers: driven by the room, placed on track, never scored. */
  cpu?: true;
  skill?: number;
  stuckMs?: number;
  /** How this kart's first throttle compared with GO. */
  launch?: "perfect" | "good" | "late";
};
export type KartRace = {
  checkpointRevision?: number;
  raceId: string;
  elapsedMs: number;
  ended: boolean;
  drivers: Driver[];
  recapVersion?: 1;
  endReason?: KartEndReason;
  powerUpVersion?: 1;
  itemRules?: KartItemRules;
  itemsWorld?: KartProjectileWorld;
  oils?: OilSlick[];
  physicsVersion?: "arcade-v2";
  handling?: KartHandling;
  /** Engine class; absent is 100. */
  speedClass?: KartSpeedClass;
  mirror?: boolean;
  weather?: KartWeather;
  bumping?: boolean;
  contactVersion?: 1;
  contactHistory?: KartContactHistoryEntry[];
  trackId?: KartTrackId;
  /** The course window × laps. */
  timeLimitMs?: number;
  /** Absent for a one-lap race. */
  laps?: KartLaps;
  /** Present on room races: the first throttle after GO can earn a start boost. */
  launchVersion?: 1;
  courseEnabled?: boolean;
  courseHistory?: { atMs: number; enabled: boolean }[];
  opponentsEnabled?: boolean;
  effectsEnabled?: boolean;
  look?: KartLookName;
  lookHistory?: KartLookHistory;
  /** Host driving-feel choices for phones and the stage; never race rules. */
  settings?: KartSettings;
  settingsHistory?: KartSettingHistory;
  effectsHistory?: { atMs: number; enabled: boolean }[];
  nearbyNumbers?: number[][];
  opponentHistory?: { atMs: number; enabled: boolean }[];
  stageMode?: KartStageMode;
  stageRevision?: number;
  stageHistory?: { atMs: number; mode: KartStageMode }[];
};

export type KartTimedInput = { playerId: string; elapsed: number; input: KartInput };

export function copyRace(race: KartRace): KartRace {
  return {
    ...race,
    itemsWorld: race.itemsWorld && copyKartProjectiles(race.itemsWorld),
    oils: race.oils?.map((o) => ({ ...o })),
    drivers: race.drivers.map((d) => ({
      ...d,
      power: d.power && {
        ...d.power,
        cooldowns: { ...d.power.cooldowns },
        hits: [...d.power.hits],
      },
      input: { ...d.input },
      physics: d.physics && { ...d.physics },
      lastSafe: d.lastSafe && { ...d.lastSafe },
      lap: d.lap && {
        crossingsMs: [...d.lap.crossingsMs],
        recoveries: d.lap.recoveries,
      },
      lapTimes: d.lapTimes && [...d.lapTimes],
    })),
  };
}
