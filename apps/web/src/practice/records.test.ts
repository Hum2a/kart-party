import { beforeEach, expect, it, vi } from "vitest";
import type { KartGhost } from "@kart-party/game";
import {
  clearAllBests,
  formatRaceTime,
  listAllBests,
  listTimeTrialBests,
  readBest,
  readGhost,
  recordBest,
  saveGhost,
} from "./records";

beforeEach(() => localStorage.clear());

const key = { trackId: "harbour-v1", laps: 3 } as const;

it("keeps only the fastest time per course and lap count", () => {
  expect(readBest(key)).toBeUndefined();
  expect(recordBest(key, 90_000, 1)).toMatchObject({
    best: { timeMs: 90_000, at: 1 },
    improved: true,
  });
  expect(recordBest(key, 95_000, 2)).toMatchObject({
    best: { timeMs: 90_000, at: 1 },
    improved: false,
  });
  expect(recordBest(key, 85_000, 3).improved).toBe(true);
  expect(readBest(key)?.timeMs).toBe(85_000);
  expect(readBest({ ...key, laps: 1 })).toBeUndefined();
});

it("ignores damaged storage instead of failing", () => {
  localStorage.setItem("kart-party:bests", "{not json");
  expect(readBest(key)).toBeUndefined();
  localStorage.setItem(
    "kart-party:bests",
    JSON.stringify({ "harbour-v1:3": { timeMs: -5 } }),
  );
  expect(readBest(key)).toBeUndefined();
});

it("formats race times for people", () => {
  expect(formatRaceTime(41_230)).toBe("41.23s");
  expect(formatRaceTime(83_050)).toBe("1:23.05");
});

it("tracks the fastest single lap separately, per engine class", () => {
  const first = recordBest(key, 90_000, 1, localStorage, [31_000, 61_000, 90_000]);
  expect(first).toMatchObject({ improved: true, lapImproved: true });
  expect(first.best.bestLapMs).toBe(29_000);
  // A slower race with a faster lap keeps the race best and takes the lap.
  const second = recordBest(key, 92_000, 2, localStorage, [28_500, 60_000, 92_000]);
  expect(second).toMatchObject({ improved: false, lapImproved: true });
  expect(second.best).toEqual({ timeMs: 90_000, at: 1, bestLapMs: 28_500 });
  expect(readBest({ ...key, speedClass: "150" })).toBeUndefined();
  expect(readBest({ ...key, speedClass: "100" })?.timeMs).toBe(90_000);
});

it("keeps a clean Time Trial apart from legacy and assisted race bests", () => {
  const clean = { ...key, mode: "timeTrial" } as const;
  const assisted = { ...key, mode: "race", cpu: 3, items: "all" } as const;
  recordBest(key, 80_000, 1);
  recordBest(assisted, 85_000, 2);
  expect(recordBest(clean, 90_000, 3).improved).toBe(true);
  expect(readBest(key)?.timeMs).toBe(80_000);
  expect(readBest(assisted)?.timeMs).toBe(85_000);
  expect(readBest({ ...assisted, items: "off" })).toBeUndefined();
  expect(listTimeTrialBests()).toMatchObject([{ ...clean, best: { timeMs: 90_000 } }]);
});

it("reads legacy ghosts separately and reports when ghost storage fails", () => {
  const old: KartGhost = {
    version: 1,
    ...key,
    speedClass: "100",
    timeMs: 80_000,
    lapsMs: [26_000, 52_000, 80_000],
    recordedAt: 1,
    poses: [0, 0, 0],
  };
  localStorage.setItem("kart-party:ghost:harbour-v1:3", JSON.stringify(old));
  const clean = { ...old, timeMs: 90_000, lapsMs: [30_000, 60_000, 90_000] };
  expect(readGhost(key)).toEqual(old);
  const trial = { ...key, mode: "timeTrial" } as const;
  expect(readGhost(trial)).toBeUndefined();
  const fail = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new DOMException("Storage full", "QuotaExceededError");
  });
  try {
    expect(saveGhost(clean)).toBe(false);
    expect(readGhost(trial)).toBeUndefined();
  } finally {
    fail.mockRestore();
  }
  expect(saveGhost(clean)).toBe(true);
  expect(readGhost(trial)).toEqual(clean);
  expect(readGhost(key)).toEqual(old);
});

it("lists personal bests across tracks, classes and modes and clears them", () => {
  recordBest(
    { trackId: "parkside-v1", laps: 1, speedClass: "50", mode: "race", cpu: 3 },
    40_000,
    1,
  );
  recordBest(
    { trackId: "party-ring-v1", laps: 1, speedClass: "150", mode: "timeTrial" },
    25_000,
    2,
  );
  const all = listAllBests();
  expect(all.map((b) => [b.trackId, b.speedClass, b.mode])).toEqual([
    ["party-ring-v1", "150", "timeTrial"],
    ["parkside-v1", "50", "race"],
  ]);
  expect(clearAllBests()).toBe(true);
  expect(listAllBests()).toEqual([]);
});
