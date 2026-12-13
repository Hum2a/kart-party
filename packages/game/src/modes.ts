import { z } from "zod";
import { kartTrackIds } from "./kart/kart-tracks.ts";
import type { KartTrackId } from "./kart/kart-race-schema.ts";
import type { KartWeather } from "./kart/kart-bodies.ts";
import type { KartSpeedClass } from "./kart/kart-driving.ts";

/** Deterministic hash for seeded modes; no clock access in the rulebook. */
export function modeSeed(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
const pick = <T>(seed: number, salt: number, values: readonly T[]): T =>
  values[(seed >>> salt) % values.length]!;

/**
 * Daily challenge (#54): the same seeded time trial for everyone on a given
 * calendar date. The date string is injected by the caller.
 */
export type DailyChallenge = {
  date: string;
  trackId: KartTrackId;
  speedClass: KartSpeedClass;
  weather: KartWeather;
  mirror: boolean;
  laps: 1 | 2 | 3;
};
export function dailyChallenge(date: string): DailyChallenge {
  const seed = modeSeed(`daily:${date}`);
  return {
    date,
    trackId: pick(seed, 0, kartTrackIds),
    speedClass: pick(seed, 5, ["50", "100", "150"] as const),
    weather: pick(seed, 8, ["dry", "dry", "wet", "sunset", "night"] as const),
    mirror: ((seed >>> 12) & 1) === 1,
    laps: pick(seed, 14, [1, 2, 3] as const),
  };
}
/** Consecutive-day streak ending today (or yesterday, still alive). */
export function dailyStreak(completed: readonly string[], today: string): number {
  const done = new Set(completed);
  const day = (offset: number) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - offset);
    return date.toISOString().slice(0, 10);
  };
  let streak = 0;
  for (let offset = done.has(today) ? 0 : 1; done.has(day(offset)); offset++) streak++;
  return streak;
}

/**
 * Quick party playlist (#52): a seeded rotation of tracks with cup-style
 * points, so a room can keep racing without the host picking every time.
 * Voting is a lobby concern; the rotation and scoring live here.
 */
export type PlaylistState = {
  seed: string;
  rounds: number;
  played: { trackId: KartTrackId; points: Record<string, number> }[];
};
export const playlistPoints = [10, 8, 6, 5, 4, 3, 2, 1] as const;
export function playlistTrack(seed: string, round: number): KartTrackId {
  return pick(modeSeed(`playlist:${seed}:${round}`), 0, kartTrackIds);
}
export function playlistNext(state: PlaylistState): KartTrackId | undefined {
  return state.played.length >= state.rounds
    ? undefined
    : playlistTrack(state.seed, state.played.length);
}
export function playlistRecord(
  state: PlaylistState,
  places: readonly { playerId: string; place: number }[],
): PlaylistState {
  const trackId = playlistNext(state);
  if (!trackId) return state;
  const points: Record<string, number> = {};
  for (const row of places) points[row.playerId] = playlistPoints[row.place - 1] ?? 0;
  return { ...state, played: [...state.played, { trackId, points }] };
}
export function playlistTable(
  state: PlaylistState,
): { playerId: string; points: number }[] {
  const totals = new Map<string, number>();
  for (const round of state.played)
    for (const [playerId, points] of Object.entries(round.points))
      totals.set(playerId, (totals.get(playerId) ?? 0) + points);
  return [...totals]
    .map(([playerId, points]) => ({ playerId, points }))
    .sort((a, b) => b.points - a.points || a.playerId.localeCompare(b.playerId));
}

/**
 * Battle arena prototype (#53): lives-based scoring over the existing item
 * rules. The arena itself reuses a track's geometry; this module owns the
 * scoring so a full mode can be built on it without a second rulebook.
 */
export type BattleState = {
  lives: Record<string, number>;
  kos: Record<string, number>;
  ended: boolean;
  winner?: string;
};
export function createBattle(playerIds: readonly string[], lives = 3): BattleState {
  return {
    lives: Object.fromEntries(playerIds.map((id) => [id, lives])),
    kos: Object.fromEntries(playerIds.map((id) => [id, 0])),
    ended: false,
  };
}
export function battleHit(
  state: BattleState,
  attackerId: string,
  victimId: string,
): BattleState {
  if (state.ended || (state.lives[victimId] ?? 0) <= 0) return state;
  const lives = { ...state.lives, [victimId]: state.lives[victimId]! - 1 };
  const kos = { ...state.kos, [attackerId]: (state.kos[attackerId] ?? 0) + 1 };
  const alive = Object.entries(lives).filter(([, n]) => n > 0);
  return {
    lives,
    kos,
    ended: alive.length <= 1,
    ...(alive.length === 1 ? { winner: alive[0]![0] } : {}),
  };
}

/**
 * Replay format (#55): versioned, inputs only. A replay re-runs through the
 * same rulebook, so it can never disagree with the race it came from.
 */
export const kartReplaySchema = z
  .object({
    version: z.literal(1),
    raceId: z.string().min(1).max(80),
    trackId: z.string().min(1).max(40),
    laps: z.number().int().min(1).max(5),
    players: z
      .array(z.object({ playerId: z.string(), name: z.string() }).strict())
      .max(100),
    inputs: z
      .array(
        z
          .object({
            playerId: z.string(),
            elapsed: z.number().int().nonnegative(),
            sequence: z.number().int().nonnegative(),
            steer: z.number().min(-1).max(1),
            gas: z.boolean(),
            brake: z.boolean(),
            drift: z.boolean(),
          })
          .strict(),
      )
      .max(200_000),
    durationMs: z.number().int().nonnegative(),
  })
  .strict();
export type KartReplay = z.infer<typeof kartReplaySchema>;
export const encodeReplay = (replay: KartReplay): string =>
  JSON.stringify(kartReplaySchema.parse(replay));
export const decodeReplay = (text: string): KartReplay =>
  kartReplaySchema.parse(JSON.parse(text));

import { createKartRace, reduceKartTimeline, type KartRace } from "./kart/kart.ts";
/** Watch a replay back: re-run its inputs through the shared rulebook. */
export function playReplay(replay: KartReplay): KartRace {
  const race = createKartRace(replay.raceId, replay.players, {
    seedGrid: true,
    trackId: replay.trackId as KartTrackId,
    laps: replay.laps as 1 | 2 | 3 | 4 | 5,
  });
  return reduceKartTimeline(
    race,
    replay.inputs.map((input) => ({
      playerId: input.playerId,
      elapsed: input.elapsed,
      input: {
        raceId: replay.raceId,
        sequence: input.sequence,
        steer: input.steer,
        gas: input.gas,
        brake: input.brake,
        drift: input.drift,
      },
    })),
    replay.durationMs,
  );
}
