import { beforeEach, expect, it } from "vitest";
import { grandPrixNextTrack } from "@kart-party/game";
import {
  clearSavedCup,
  readLastPracticeSetup,
  readPracticePreferences,
  readSavedCup,
  writeLastPracticeSetup,
  writePracticePreferences,
  writeSavedCup,
  type SavedCup,
} from "./persistence";
import {
  buildProgressExport,
  clearAllProgress,
  formatDistance,
  formatDriftTime,
  readPersonalStats,
  readRecentRaces,
  recordPersonalStats,
  recordRecentRace,
  winRatePercent,
} from "./progression";

beforeEach(() => localStorage.clear());

it("keeps a separate setup for each practice mode", () => {
  const initial = readPracticePreferences();
  writePracticePreferences({
    mode: "timeTrial",
    drafts: {
      ...initial.drafts,
      race: { ...initial.drafts.race, trackId: "beach-v1" },
      timeTrial: {
        ...initial.drafts.timeTrial,
        showGhost: false,
        showSplits: false,
        rules: { ...initial.drafts.timeTrial.rules, laps: 1, speedClass: "150" },
      },
    },
  });
  expect(readPracticePreferences()).toMatchObject({
    mode: "timeTrial",
    drafts: {
      race: { trackId: "beach-v1", rules: { laps: 3 } },
      timeTrial: {
        showGhost: false,
        showSplits: false,
        rules: { laps: 1, speedClass: "150" },
      },
    },
  });
});

it("restores a cup from the completed round and preserves its setup", () => {
  const saved: SavedCup = {
    setup: {
      mode: "grandPrix",
      trackId: "party-ring-v1",
      name: "Ada",
      driver: "royal",
      paint: "grape",
      laps: 1,
      cpu: 1,
      cpuLevel: "hard",
      items: "classic",
      speedClass: "150",
    },
    cup: {
      cupId: "starter-cup",
      races: [
        [
          {
            playerId: "p-practice01",
            name: "Ada",
            timeMs: 20_000,
            place: 1,
            cpu: false,
          },
        ],
      ],
    },
  };
  expect(writeSavedCup(saved)).toBe(true);
  const restored = readSavedCup();
  expect(restored).toEqual({
    status: "ready",
    value: {
      ...saved,
      setup: {
        ...saved.setup,
        mirror: false,
        weather: "dry",
        bumping: true,
        itemFrequency: "normal",
      },
    },
  });
  if (restored.status === "ready")
    expect(grandPrixNextTrack(restored.value.cup)).toBe("parkside-v1");
  expect(clearSavedCup()).toBe(true);
  expect(readSavedCup()).toEqual({ status: "empty" });
});

it("detects an incompatible saved cup so the player can clear it", () => {
  localStorage.setItem("kart-party:practice-cup", JSON.stringify({ version: 999 }));
  expect(readSavedCup()).toEqual({ status: "invalid" });
});

it("retains individual local progression counters across races", () => {
  recordPersonalStats({
    racesFinished: 1,
    chargedDrifts: 4,
    distanceMetres: 320,
    driftTimeMs: 1_500,
  });
  recordPersonalStats({
    racesFinished: 1,
    racesWon: 1,
    itemHits: 2,
    distanceMetres: 480,
    driftTimeMs: 2_500,
  });
  const stats = readPersonalStats();
  expect(stats).toEqual({
    racesFinished: 2,
    racesWon: 1,
    cupsFinished: 0,
    cupsWon: 0,
    chargedDrifts: 4,
    itemHits: 2,
    distanceMetres: 800,
    driftTimeMs: 4_000,
  });
  expect(winRatePercent(stats)).toBe(50);
  expect(formatDistance(800)).toBe("800 m");
  expect(formatDistance(2_450)).toBe("2.45 km");
  expect(formatDriftTime(4_000)).toBe("4.0s");
  expect(formatDriftTime(72_000)).toBe("1m 12s");
});

it("records recent races, exports JSON snapshot, and clears local progress", () => {
  recordRecentRace({
    at: 123,
    trackId: "party-ring-v1",
    mode: "race",
    laps: 1,
    speedClass: "50",
    place: 1,
    racers: 4,
    timeMs: 30_000,
    distanceMetres: 270,
    driftTimeMs: 900,
  });
  expect(readRecentRaces()).toHaveLength(1);
  const exported = buildProgressExport("2026-12-15T00:00:00.000Z");
  expect(exported.recentRaces).toHaveLength(1);
  expect(clearAllProgress()).toBe(true);
  expect(readRecentRaces()).toEqual([]);
});

it("remembers the player's last completed practice setup", () => {
  expect(readLastPracticeSetup()).toBeNull();
  expect(
    writeLastPracticeSetup({
      mode: "race",
      trackId: "harbour-v1",
      cupId: "starter-cup",
      rules: {
        laps: 2,
        cpu: 5,
        cpuLevel: "hard",
        items: "all",
        speedClass: "150",
        mirror: false,
        weather: "wet",
        bumping: true,
        itemFrequency: "plenty",
      },
      showGhost: true,
      showSplits: true,
    }),
  ).toBe(true);
  expect(readLastPracticeSetup()).toMatchObject({
    mode: "race",
    trackId: "harbour-v1",
    rules: { laps: 2, speedClass: "150", cpuLevel: "hard" },
  });
});
