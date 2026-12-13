import { describe, expect, it } from "vitest";
import { kartTrackId, leaderboardRulesVersion } from "@kart-party/game";
import { boardFor, fetchLeaderboard, submitLeaderboard } from "./leaderboard";

const board = boardFor(kartTrackId, 1, "100");
const okBody = {
  board: { ...board, rulesVersion: leaderboardRulesVersion },
  entries: [
    {
      id: "entry-12345678",
      name: "Ada",
      timeMs: 13_195,
      lapsMs: [13_195],
      submittedAt: 1,
    },
  ],
};

describe("leaderboard api", () => {
  it("fetches and validates the public board", async () => {
    const fetcher = async (url: string) => {
      expect(url).toContain("/api/leaderboard?");
      return new Response(JSON.stringify(okBody), { status: 200 });
    };
    const result = await fetchLeaderboard(board, fetcher as typeof fetch);
    expect(result).toMatchObject({ ok: true, entries: [{ name: "Ada" }] });
  });

  it("surfaces the server's message on refusal", async () => {
    const fetcher = async () =>
      new Response(
        JSON.stringify({ message: "That pace is faster than a kart can hold." }),
        {
          status: 422,
        },
      );
    const ghost = {
      version: 1 as const,
      trackId: kartTrackId,
      laps: 1,
      speedClass: "100" as const,
      timeMs: 1_000,
      lapsMs: [1_000],
      recordedAt: 0,
      poses: [0, 0, 0],
    };
    const result = await submitLeaderboard("Ada", ghost, fetcher as typeof fetch);
    expect(result).toEqual({
      ok: false,
      message: "That pace is faster than a kart can hold.",
    });
  });

  it("fails gently when offline", async () => {
    const fetcher = async () => {
      throw new Error("offline");
    };
    expect(await fetchLeaderboard(board, fetcher as typeof fetch)).toEqual({
      ok: false,
      message: "The leaderboard could not be reached.",
    });
  });
});
