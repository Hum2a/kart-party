import { kartRollbackSchema } from "./kart-rollback-schema.ts";
/**
 * The race view every page validates in a room snapshot. It stays apart from
 * kart.ts so the join and lobby pages do not load the driving code or track geometry.
 */
import { z } from "zod";
import { kartPresentationSchema } from "./kart-events.ts";
import { parkTrackId } from "./kart-park.ts";
import { kartPowerViewSchema } from "./kart-powers.ts";
import { harbourTrackId } from "./kart-harbour.ts";
import {
  beachTrackId,
  cityTrackId,
  orchardTrackId,
  pocketTrackId,
  summitTrackId,
} from "./kart-track-ids.ts";
import { polylineTrackLimitMs } from "./kart-route.ts";
import { kartSettingsSchema } from "./kart-settings.ts";
import { kartSpectatorSchema } from "./kart-spectator.ts";
import { kartDnfReasonSchema } from "./kart-recap.ts";
import { kartBodySchema, kartWeatherSchema } from "./kart-bodies.ts";

export const kartTrackId = "party-ring-v1" as const;
export const kartLimitMs = 45_000;
/** Laps a host can choose in a kart-only lobby; packs stay one lap. */
export const kartLapsSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);
export type KartLaps = z.infer<typeof kartLapsSchema>;
/** CPU racers a host can add to a kart-only lobby. */
export const kartCpuCountSchema = z.number().int().min(0).max(7);
/** The longest race window: five laps of a three-minute course. */
export const kartMaxLimitMs = polylineTrackLimitMs * 5;
/**
 * Party races are open-ended: a race ends when every guest has finished or the
 * host ends it, never at the first finish. The room clock still needs a ceiling,
 * so a party race gets the longest window a race can hold.
 */
export const kartOpenRaceMs = kartMaxLimitMs;
/** A race whose window is the open-race ceiling shows race time, not a countdown. */
export const isOpenKartRace = (race: { timeLimitMs: number }) =>
  race.timeLimitMs >= kartOpenRaceMs;
export type KartTrackId =
  | typeof kartTrackId
  | typeof parkTrackId
  | typeof harbourTrackId
  | typeof cityTrackId
  | typeof summitTrackId
  | typeof beachTrackId
  | typeof orchardTrackId
  | typeof pocketTrackId;
/** Optional host presentation choice; absence preserves the legacy renderer. */
export const kartLookNameSchema = z.enum([
  "off",
  "daylight",
  "warm",
  "crisp",
  "cool",
  "race",
]);
export type KartLookName = z.infer<typeof kartLookNameSchema>;
export const kartLookHistorySchema = z
  .array(
    z
      .object({
        atMs: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        preset: kartLookNameSchema,
      })
      .strict(),
  )
  .max(20);
export type KartLookHistory = z.infer<typeof kartLookHistorySchema>;
export const kartDriverSchema = z
  .object({
    playerId: z.string(),
    name: z.string().min(1).max(24),
    number: z.number().int().positive(),
    gridPosition: z.number().int().min(1).max(100).optional(),
    x: z.number().finite(),
    z: z.number().finite(),
    heading: z.number().finite(),
    speed: z.number().finite(),
    turnRate: z.number().finite().min(-10).max(10).optional(),
    contact: z.boolean().optional(),
    progress: z.number().min(0).max(1),
    checkpoint: z.number().int().min(0).max(8),
    // Defaults accept older stored/public snapshots during a rolling update.
    driftCharge: z.number().min(0).max(1).default(0),
    driftChargeMs: z.number().min(0).max(2400).optional(),
    boostRemainingMs: z.number().int().min(0).max(1200).default(0),
    drifting: z.boolean().default(false),
    driftLevel: z.number().int().min(0).max(3).optional(),
    boostLevel: z.number().int().min(0).max(3).optional(),
    height: z.number().min(0).max(20).optional(),
    wrongWay: z.boolean().default(false),
    status: z.enum(["RACING", "FINISHED", "DNF"]),
    dnfReason: kartDnfReasonSchema.optional(),
    /** The finish time: the whole race, however many laps. */
    lapTimeMs: z.number().int().nonnegative().nullable(),
    /** Multi-lap races only: the lap this kart is on, and when each lap ended. */
    lap: z.number().int().min(1).max(3).optional(),
    lapsMs: z.array(z.number().int().nonnegative()).max(5).optional(),
    body: kartBodySchema.optional(),
    /** Drafting behind another kart, then the reduced-drag burst. */
    slipstream: z.enum(["charging", "active"]).optional(),
    /** A CPU racer the room drives; it takes places but never scores. */
    cpu: z.literal(true).optional(),
    /** A boosted start, shown for the race's opening seconds. */
    launch: z.enum(["perfect", "good"]).optional(),
  })
  .strict();
export type KartDriver = z.infer<typeof kartDriverSchema>;
export const kartRaceSchema = z
  .object({
    timingMode: z.literal("device-v1").optional(),
    rollback: kartRollbackSchema.optional(),
    raceId: z.string(),
    trackId: z.enum([
      kartTrackId,
      parkTrackId,
      harbourTrackId,
      cityTrackId,
      summitTrackId,
      orchardTrackId,
      pocketTrackId,
      beachTrackId,
    ]),
    timeLimitMs: z.number().int().positive().max(kartMaxLimitMs),
    finishDeadlineMs: z.number().int().positive().max(kartMaxLimitMs).optional(),
    elapsedMs: z.number().int().min(0).max(kartMaxLimitMs),
    /** Present for races of more than one lap. */
    laps: kartLapsSchema.optional(),
    ended: z.boolean(),
    selfPlayerId: z.string().nullable(),
    inputCursor: z.number().int().nonnegative().nullable(),
    // Frozen race size; phone leaderboards intentionally contain only a shortlist.
    participantCount: z.number().int().min(0).max(100).optional(),
    powers: kartPowerViewSchema.optional(),
    courseEnabled: z.boolean().optional(),
    opponentsEnabled: z.boolean().optional(),
    effectsEnabled: z.boolean().optional(),
    look: kartLookNameSchema.optional().catch(undefined),
    speedClass: z.enum(["50", "100", "150"]).optional(),
    mirror: z.boolean().optional(),
    weather: kartWeatherSchema.optional(),
    bumping: z.boolean().optional(),
    // Host driving-feel choices; absent means the defaults in kart-settings.ts.
    settings: kartSettingsSchema.optional(),
    spectator: kartSpectatorSchema.optional().catch(undefined),
    // Unsupported cosmetic metadata must not invalidate authoritative driving state.
    presentation: kartPresentationSchema.optional().catch(undefined),
    participants: z.array(kartDriverSchema).max(100),
    nearby: z
      .array(kartDriverSchema)
      .max(8)
      .refine(
        (drivers) => new Set(drivers.map((d) => d.playerId)).size === drivers.length,
      )
      .optional()
      .catch(undefined),
    leaderboard: z
      .array(
        z
          .object({
            playerId: z.string(),
            name: z.string(),
            timeMs: z.number().int().nullable(),
            finished: z.boolean(),
            place: z.number().int().positive(),
            points: z.number().int().nonnegative(),
            cpu: z.literal(true).optional(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
export type KartRaceView = z.infer<typeof kartRaceSchema>;
export const kartTickMs = 100;
/** Controls closer than this are the same hold, not a new intent. */
export const kartInputGapMs = 50;
export const kartNeutral = { steer: 0, gas: false, brake: false, drift: false };
export const kartControlsSchema = z
  .object({
    steer: z.number().finite().min(-1).max(1),
    gas: z.boolean(),
    brake: z.boolean(),
    drift: z.boolean(),
  })
  .strict();
export type KartControls = z.infer<typeof kartControlsSchema>;
/**
 * Where a phone-timed kart is on its own device: its race time, position and
 * velocity. The room adopts it after checking it is believable, so the room's
 * copy of the kart (what other racers see, items, sectors) stays with the phone.
 */
export const kartPoseReportSchema = z
  .object({
    at: z.number().int().min(0).max(kartMaxLimitMs),
    x: z.number().finite().min(-5000).max(5000),
    z: z.number().finite().min(-5000).max(5000),
    heading: z.number().finite().min(-1000).max(1000),
    vx: z.number().finite().min(-200).max(200),
    vz: z.number().finite().min(-200).max(200),
  })
  .strict();
export type KartPoseReport = z.infer<typeof kartPoseReportSchema>;
export const kartInputSchema = kartControlsSchema
  .extend({
    raceId: z.string().min(1).max(120),
    sequence: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    pose: kartPoseReportSchema.optional(),
  })
  .strict();
export type KartInput = z.infer<typeof kartInputSchema>;
/** A race tick sent instead of a full snapshot. The client merges it into its last snapshot. */
export const kartFrameSchema = z.object({
  kind: z.literal("kart"),
  scope: z.literal("public"),
  stateVersion: z.number().int().nonnegative(),
  serverNow: z.number().int(),
  submissionCount: z.number().int().nonnegative(),
  kart: kartRaceSchema,
});
export type KartFrame = z.infer<typeof kartFrameSchema>;
