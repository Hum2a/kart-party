import { describe, expect, it } from "vitest";
import {
  battleHit,
  createBattle,
  dailyChallenge,
  dailyStreak,
  decodeReplay,
  encodeReplay,
  playReplay,
  playlistNext,
  playlistRecord,
  playlistTable,
  type PlaylistState,
} from "../src/index.ts";

describe("modes", () => {
  it("daily challenge is seeded by date and streaks count back", () => {
    expect(dailyChallenge("2026-12-14")).toEqual(dailyChallenge("2026-12-14"));
    expect(dailyChallenge("2026-12-14").date).toBe("2026-12-14");
    expect(dailyStreak(["2026-12-12", "2026-12-13", "2026-12-14"], "2026-12-14")).toBe(
      3,
    );
    expect(dailyStreak(["2026-12-13"], "2026-12-14")).toBe(1);
    expect(dailyStreak([], "2026-12-14")).toBe(0);
  });

  it("playlist rotates tracks and totals points", () => {
    let state: PlaylistState = { seed: "party", rounds: 2, played: [] };
    const first = playlistNext(state);
    expect(first).toBeTruthy();
    state = playlistRecord(state, [
      { playerId: "p-a", place: 1 },
      { playerId: "p-b", place: 2 },
    ]);
    state = playlistRecord(state, [
      { playerId: "p-b", place: 1 },
      { playerId: "p-a", place: 2 },
    ]);
    expect(playlistNext(state)).toBeUndefined();
    expect(playlistTable(state)).toEqual([
      { playerId: "p-a", points: 18 },
      { playerId: "p-b", points: 18 },
    ]);
  });

  it("battle ends when one kart is left standing", () => {
    let state = createBattle(["p-a", "p-b"], 1);
    state = battleHit(state, "p-a", "p-b");
    expect(state.ended).toBe(true);
    expect(state.winner).toBe("p-a");
    expect(state.kos["p-a"]).toBe(1);
  });

  it("replays round-trip and re-run through the rulebook", () => {
    const replay = {
      version: 1 as const,
      raceId: "replay-1",
      trackId: "parkside-v1",
      laps: 1,
      players: [{ playerId: "p-a", name: "Ada" }],
      inputs: Array.from({ length: 10 }, (_, i) => ({
        playerId: "p-a",
        elapsed: i * 300,
        sequence: i + 1,
        steer: 0,
        gas: true,
        brake: false,
        drift: false,
      })),
      durationMs: 3000,
    };
    const decoded = decodeReplay(encodeReplay(replay));
    expect(decoded).toEqual(replay);
    const race = playReplay(decoded);
    expect(race.elapsedMs).toBe(3000);
    expect(race.drivers[0]!.speed).toBeGreaterThan(0);
  });
});
