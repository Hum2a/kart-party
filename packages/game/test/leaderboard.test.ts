import { describe, expect, it } from "vitest";
import {
  leaderboardBoardKey,
  leaderboardRulesVersion,
  leaderboardSubmissionSchema,
  pocketTrackId,
  validateLeaderboardGhost,
  type KartGhost,
} from "../src/index.ts";
import { polylineTracks } from "../src/kart/kart-polyline-tracks.ts";

/** A steady 20 m/s lap of Pocket Circuit, sampled like a real ghost. */
function steadyGhost(speed = 20): KartGhost {
  const route = polylineTracks[pocketTrackId]!.route;
  const timeMs = Math.round((route.lapLength / speed) * 1000);
  const poses: number[] = [];
  for (let t = 0; t <= timeMs; t += 100) {
    const point = route.point((t / 1000) * speed);
    poses.push(point.x, point.z, point.heading);
  }
  return {
    version: 1,
    trackId: pocketTrackId,
    laps: 1,
    speedClass: "100",
    timeMs,
    lapsMs: [timeMs],
    recordedAt: 0,
    poses,
  };
}

describe("leaderboard ghost validation", () => {
  it("accepts a plausible recorded lap", () => {
    expect(validateLeaderboardGhost(steadyGhost())).toEqual({ ok: true });
  });

  it("rejects lap times that do not add up", () => {
    const ghost = steadyGhost();
    expect(
      validateLeaderboardGhost({ ...ghost, lapsMs: [ghost.timeMs - 5_000] }).ok,
    ).toBe(false);
    expect(validateLeaderboardGhost({ ...ghost, laps: 2 }).ok).toBe(false);
  });

  it("rejects a truncated recording", () => {
    const ghost = steadyGhost();
    expect(
      validateLeaderboardGhost({ ...ghost, poses: ghost.poses.slice(0, 30) }).ok,
    ).toBe(false);
  });

  it("rejects teleports between samples", () => {
    const ghost = steadyGhost();
    const poses = [...ghost.poses];
    poses[30] = poses[30]! + 50;
    expect(validateLeaderboardGhost({ ...ghost, poses }).ok).toBe(false);
  });

  it("rejects a pace no kart can hold", () => {
    expect(validateLeaderboardGhost(steadyGhost(45)).ok).toBe(false);
  });

  it("rejects a recording that does not cover the course", () => {
    const ghost = steadyGhost();
    const poses = ghost.poses.map((value, i) => (i % 3 === 2 ? value : value / 4));
    expect(validateLeaderboardGhost({ ...ghost, poses })).toEqual({
      ok: false,
      message: "The recording does not cover the course.",
    });
  });

  it("rejects a recording that wanders far from the course", () => {
    const ghost = steadyGhost(12);
    const poses = [...ghost.poses];
    for (let i = 0; i < poses.length / 3; i++)
      poses[i * 3]! += i % 2 === 0 ? 1.8 : -1.8;
    expect(validateLeaderboardGhost({ ...ghost, poses })).toEqual({
      ok: false,
      message: "The recording wanders too far from the course.",
    });
  });
});

describe("leaderboard identity", () => {
  it("keys boards by rules version so old times are never compared", () => {
    expect(
      leaderboardBoardKey({
        trackId: pocketTrackId,
        laps: 3,
        speedClass: "150",
        rulesVersion: leaderboardRulesVersion,
      }),
    ).toBe(`${leaderboardRulesVersion}:${pocketTrackId}:3:150`);
  });

  it("filters display names and requires a device-bound ID", () => {
    const base = { deviceId: "device-1234567890", ghost: steadyGhost() };
    expect(
      leaderboardSubmissionSchema.safeParse({ ...base, name: "Ada" }).success,
    ).toBe(true);
    expect(
      leaderboardSubmissionSchema.safeParse({ ...base, name: "admin" }).success,
    ).toBe(false);
    expect(
      leaderboardSubmissionSchema.safeParse({ ...base, deviceId: "x", name: "Ada" })
        .success,
    ).toBe(false);
  });
});
