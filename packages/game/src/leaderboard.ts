import { z } from "zod";
import { ghostStepMs, kartGhostSchema, type KartGhost } from "./ghost.ts";
import { kartSpeedClasses, kartSpeedFactor } from "./kart/kart-driving.ts";
import { kartTrackCatalogue, kartTrackIdSchema } from "./kart/kart-tracks.ts";
import { nicknameSchema } from "./protocol.ts";

/**
 * Global time-trial leaderboards (#56), under the identity decision on #122:
 * a device-bound anonymous ID plus a player-chosen, filtered display name.
 * No accounts; public boards show display names only.
 *
 * Boards are keyed by track, laps, speed class and this rules version, so
 * times set under different physics are never compared. Bump the version
 * whenever driving, tracks or time-trial rules change what a time means.
 * It matches the local records version in apps/web/src/practice/records.ts.
 */
export const leaderboardRulesVersion = "rules-v2";
export const leaderboardSize = 10;

/** Random ID minted on the device and kept in local storage. Not a fingerprint. */
export const deviceIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

export const leaderboardBoardSchema = z
  .object({
    trackId: kartTrackIdSchema,
    laps: z.number().int().min(1).max(3),
    speedClass: z.enum(kartSpeedClasses),
    rulesVersion: z.literal(leaderboardRulesVersion),
  })
  .strict();
export type LeaderboardBoard = z.infer<typeof leaderboardBoardSchema>;

export const leaderboardBoardKey = (board: LeaderboardBoard) =>
  `${board.rulesVersion}:${board.trackId}:${board.laps}:${board.speedClass}`;

/**
 * A submission carries the whole ghost. The server replays it sample by
 * sample (validateLeaderboardGhost) before anything is stored; the ghost
 * itself is then discarded and only the score is kept.
 */
export const leaderboardSubmissionSchema = z
  .object({
    deviceId: deviceIdSchema,
    name: nicknameSchema,
    ghost: kartGhostSchema,
  })
  .strict();
export type LeaderboardSubmission = z.infer<typeof leaderboardSubmissionSchema>;

/** What the public board shows: a display name and a time, nothing else. */
export const leaderboardEntrySchema = z
  .object({
    /** Opaque ID used only to report this entry. */
    id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    name: nicknameSchema,
    timeMs: z.number().int().positive(),
    lapsMs: z.array(z.number().int().positive()).max(3),
    submittedAt: z.number().int().nonnegative(),
  })
  .strict();
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;

export const leaderboardResponseSchema = z
  .object({
    board: leaderboardBoardSchema,
    entries: z.array(leaderboardEntrySchema).max(leaderboardSize),
  })
  .strict();
export type LeaderboardResponse = z.infer<typeof leaderboardResponseSchema>;

export const leaderboardReportSchema = z
  .object({
    deviceId: deviceIdSchema,
    board: leaderboardBoardSchema,
    entryId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  })
  .strict();
export type LeaderboardReport = z.infer<typeof leaderboardReportSchema>;

/** Reports from this many distinct devices hide an entry pending review. */
export const leaderboardReportHideThreshold = 3;

export type GhostCheck = { ok: true } | { ok: false; message: string };
const refuse = (message: string): GhostCheck => ({ ok: false, message });

/**
 * Replay a submitted ghost and check it could be a real run on its track:
 * one pose per tick for the whole time, lap times that add up, no sample
 * moving faster than a boosted kart can, a path about as long as the course,
 * and an average pace a kart can actually hold. This is plausibility, not
 * proof — a determined cheat can fabricate a plausible ghost — but it stops
 * invented times, teleports and truncated runs, and the report path covers
 * the rest.
 */
export function validateLeaderboardGhost(ghost: KartGhost): GhostCheck {
  const track = kartTrackCatalogue.find((entry) => entry.id === ghost.trackId);
  if (!track) return refuse("That track is not on the leaderboard.");
  if (ghost.lapsMs.length !== ghost.laps)
    return refuse("The run does not have a time for every lap.");
  let previous = 0;
  for (const lapEnd of ghost.lapsMs) {
    if (lapEnd <= previous) return refuse("The lap times do not add up.");
    previous = lapEnd;
  }
  if (Math.abs(previous - ghost.timeMs) > ghostStepMs)
    return refuse("The lap times do not add up to the finish time.");

  const samples = ghost.poses.length / 3;
  const expected = Math.floor(ghost.timeMs / ghostStepMs) + 1;
  if (samples < expected - 2 || samples > expected + 2)
    return refuse("The recording does not cover the whole run.");

  const factor = kartSpeedFactor[ghost.speedClass];
  // Solo top speed is about 30 m/s at 100cc; boosts overshoot briefly.
  const maxSampleSpeed = 52 * factor;
  let pathMetres = 0;
  for (let i = 1; i < samples; i++) {
    const dx = ghost.poses[i * 3]! - ghost.poses[(i - 1) * 3]!;
    const dz = ghost.poses[i * 3 + 1]! - ghost.poses[(i - 1) * 3 + 1]!;
    const step = Math.hypot(dx, dz);
    if (step / (ghostStepMs / 1000) > maxSampleSpeed)
      return refuse("The recording moves faster than a kart can.");
    pathMetres += step;
  }
  const courseMetres = track.route.metres * ghost.laps;
  // Shortcuts shave the route; wandering adds to it. Neither by this much.
  if (pathMetres < courseMetres * 0.7)
    return refuse("The recording does not cover the course.");
  if (pathMetres > courseMetres * 1.8)
    return refuse("The recording wanders too far from the course.");
  const averageSpeed = courseMetres / (ghost.timeMs / 1000);
  if (averageSpeed > 36 * factor)
    return refuse("That pace is faster than a kart can hold.");
  return { ok: true };
}
