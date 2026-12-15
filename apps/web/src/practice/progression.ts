import {
  kartSpeedClasses,
  kartTrackCatalogue,
  type KartLaps,
  type KartSpeedClass,
  type KartTrackId,
} from "@kart-party/game";
import { getUnlocked } from "../unlocks/unlocks";
import { clearAllBests, listAllBests, type PracticeMode } from "./records";

export type PersonalStats = {
  racesFinished: number;
  racesWon: number;
  cupsFinished: number;
  cupsWon: number;
  chargedDrifts: number;
  itemHits: number;
  distanceMetres: number;
  driftTimeMs: number;
};

export type RecentRace = {
  at: number;
  trackId: KartTrackId;
  mode: PracticeMode;
  laps: KartLaps;
  speedClass: KartSpeedClass;
  place?: number;
  racers: number;
  timeMs: number | null;
  bestLapMs?: number;
  distanceMetres: number;
  driftTimeMs: number;
};

const empty: PersonalStats = {
  racesFinished: 0,
  racesWon: 0,
  cupsFinished: 0,
  cupsWon: 0,
  chargedDrifts: 0,
  itemHits: 0,
  distanceMetres: 0,
  driftTimeMs: 0,
};
const counters = Object.keys(empty) as (keyof PersonalStats)[];
const key = "kart-party:solo-stats";
const recentKey = "kart-party:recent-races";
const maxRecent = 20;
const validTracks = new Set<string>(kartTrackCatalogue.map((t) => t.id));
const validClasses = new Set<string>(kartSpeedClasses);
const validModes = new Set<string>(["race", "grandPrix", "timeTrial"]);

export function readPersonalStats(): PersonalStats {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (saved?.version !== 1) return { ...empty };
    const stats = { ...empty };
    for (const counter of counters) {
      const value = saved.stats?.[counter];
      if (Number.isSafeInteger(value) && value >= 0) stats[counter] = value;
    }
    return stats;
  } catch {
    return { ...empty };
  }
}

export function recordPersonalStats(change: Partial<PersonalStats>) {
  const stats = { ...readPersonalStats() };
  for (const counter of counters) {
    const delta = Math.round(change[counter] ?? 0);
    if (Number.isFinite(delta) && delta > 0) stats[counter] += delta;
  }
  try {
    localStorage.setItem(key, JSON.stringify({ version: 1, stats }));
  } catch {
    // The race and existing data remain usable if this browser refuses a save.
  }
}

export function clearPersonalStats(): boolean {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function isValidRecentRace(raw: unknown): raw is RecentRace {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.at === "number" &&
    Number.isFinite(r.at) &&
    typeof r.trackId === "string" &&
    validTracks.has(r.trackId) &&
    typeof r.mode === "string" &&
    validModes.has(r.mode) &&
    (r.laps === 1 || r.laps === 2 || r.laps === 3) &&
    typeof r.speedClass === "string" &&
    validClasses.has(r.speedClass) &&
    typeof r.racers === "number" &&
    Number.isInteger(r.racers) &&
    r.racers >= 1 &&
    (r.timeMs === null ||
      (typeof r.timeMs === "number" && Number.isFinite(r.timeMs))) &&
    typeof r.distanceMetres === "number" &&
    Number.isFinite(r.distanceMetres) &&
    r.distanceMetres >= 0 &&
    typeof r.driftTimeMs === "number" &&
    Number.isFinite(r.driftTimeMs) &&
    r.driftTimeMs >= 0
  );
}

export function readRecentRaces(): RecentRace[] {
  try {
    const saved = JSON.parse(localStorage.getItem(recentKey) ?? "null");
    if (saved?.version !== 1 || !Array.isArray(saved.races)) return [];
    return saved.races.filter(isValidRecentRace).slice(0, maxRecent);
  } catch {
    return [];
  }
}

export function recordRecentRace(race: RecentRace) {
  const current = readRecentRaces();
  const next = [race, ...current].slice(0, maxRecent);
  try {
    localStorage.setItem(recentKey, JSON.stringify({ version: 1, races: next }));
  } catch {
    // Storage unavailable; recent races are best-effort.
  }
}

export function clearRecentRaces(): boolean {
  try {
    localStorage.removeItem(recentKey);
    return true;
  } catch {
    return false;
  }
}

export function winRatePercent(stats: PersonalStats): number | null {
  if (stats.racesFinished <= 0) return null;
  return Math.round((stats.racesWon / stats.racesFinished) * 100);
}

export function formatDistance(metres: number): string {
  if (metres >= 1000) return `${(metres / 1000).toFixed(2)} km`;
  return `${Math.round(metres)} m`;
}

export function formatDriftTime(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

export function buildProgressExport(exportedAt = new Date().toISOString()) {
  return {
    version: 1,
    exportedAt,
    stats: readPersonalStats(),
    recentRaces: readRecentRaces(),
    bests: listAllBests(),
    unlocks: [...getUnlocked()],
  };
}

export function clearAllProgress(): boolean {
  const statsCleared = clearPersonalStats();
  const recentCleared = clearRecentRaces();
  const bestsCleared = clearAllBests();
  return statsCleared && recentCleared && bestsCleared;
}
