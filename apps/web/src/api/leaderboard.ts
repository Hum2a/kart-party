import {
  leaderboardResponseSchema,
  leaderboardRulesVersion,
  type KartGhost,
  type KartSpeedClass,
  type KartTrackId,
  type LeaderboardBoard,
  type LeaderboardEntry,
} from "@kart-party/game";
import { deviceId } from "../live/identity";

export const boardFor = (
  trackId: KartTrackId,
  laps: number,
  speedClass: KartSpeedClass,
): LeaderboardBoard => ({
  trackId,
  laps,
  speedClass,
  rulesVersion: leaderboardRulesVersion,
});

type Result =
  | { ok: true; entries: LeaderboardEntry[]; placed?: boolean }
  | { ok: false; message: string };

async function read(response: Response): Promise<Result> {
  const body = (await response.json().catch(() => null)) as {
    message?: unknown;
    placed?: unknown;
  } | null;
  if (!response.ok)
    return {
      ok: false,
      message:
        typeof body?.message === "string"
          ? body.message
          : "The leaderboard could not be reached.",
    };
  const parsed = leaderboardResponseSchema.safeParse(body);
  return parsed.success
    ? {
        ok: true,
        entries: parsed.data.entries,
        ...(typeof body?.placed === "boolean" ? { placed: body.placed } : {}),
      }
    : { ok: false, message: "The leaderboard sent something unexpected." };
}

const post = (path: string, payload: unknown, fetcher: typeof fetch) =>
  fetcher(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });

/** The public top 10 for one board. Display names and times only. */
export async function fetchLeaderboard(
  board: LeaderboardBoard,
  fetcher: typeof fetch = fetch,
): Promise<Result> {
  try {
    const query = new URLSearchParams({
      trackId: board.trackId,
      laps: String(board.laps),
      speedClass: board.speedClass,
    });
    return await read(
      await fetcher(`/api/leaderboard?${query}`, {
        signal: AbortSignal.timeout(8_000),
      }),
    );
  } catch {
    return { ok: false, message: "The leaderboard could not be reached." };
  }
}

/**
 * Submit a best run. The ghost goes to the server for validation and is
 * discarded there; only the score and display name are kept.
 */
export async function submitLeaderboard(
  name: string,
  ghost: KartGhost,
  fetcher: typeof fetch = fetch,
): Promise<Result> {
  try {
    return await read(
      await post("/api/leaderboard", { deviceId: deviceId(), name, ghost }, fetcher),
    );
  } catch {
    return { ok: false, message: "The leaderboard could not be reached." };
  }
}

export async function reportLeaderboardEntry(
  board: LeaderboardBoard,
  entryId: string,
  fetcher: typeof fetch = fetch,
): Promise<Result> {
  try {
    return await read(
      await post(
        "/api/leaderboard/report",
        { deviceId: deviceId(), board, entryId },
        fetcher,
      ),
    );
  } catch {
    return { ok: false, message: "The leaderboard could not be reached." };
  }
}
