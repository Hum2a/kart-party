import {
  kartGhostSchema,
  kartSpeedClasses,
  kartTrackCatalogue,
  kartTrackName,
  lapDurations,
  type KartGhost,
  type KartLaps,
  type KartSpeedClass,
  type KartTrackId,
  type RoomSettings,
} from "@kart-party/game";
import { noteStorageFailure } from "../storage-health";

/**
 * Personal bests for one course, lap count and engine class, kept in this
 * browser only. The best single lap is tracked separately from the best race,
 * so a fast lap in a slow race still counts.
 */
export type BestRecord = { timeMs: number; at: number; bestLapMs?: number };
export type PracticeMode = "race" | "grandPrix" | "timeTrial";
export type RecordKey = {
  trackId: KartTrackId;
  laps: KartLaps;
  speedClass?: KartSpeedClass;
  /** An omitted mode reads the original mixed-rules records. */
  mode?: PracticeMode;
  cpu?: RoomSettings["cpu"];
  cpuLevel?: RoomSettings["cpuLevel"];
  items?: RoomSettings["items"];
};

const storageKey = "kart-party:bests";
type Store = Record<string, BestRecord>;

// A layout, class or rules change that affects comparison gets a new version.
const rulesVersion = "rules-v2";
function keyOf({
  trackId,
  laps,
  speedClass = "100",
  mode,
  cpu,
  cpuLevel,
  items,
}: RecordKey) {
  if (!mode)
    return speedClass === "100"
      ? `${trackId}:${laps}`
      : `${trackId}:${laps}:${speedClass}`;
  const course = `${rulesVersion}:${mode}:${trackId}:${laps}:${speedClass}`;
  if (mode === "timeTrial") return course;
  const opponents = cpu ?? 0;
  return `${course}:${items ?? "off"}:${opponents}:${opponents ? (cpuLevel ?? "normal") : "none"}`;
}

const positive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

function load(storage: Storage | undefined): Store {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(storageKey) ?? "{}");
    if (!parsed || typeof parsed !== "object") return {};
    const store: Store = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const record = value as Partial<BestRecord> | null;
      if (record && positive(record.timeMs) && typeof record.at === "number")
        store[key] = {
          timeMs: record.timeMs,
          at: record.at,
          ...(positive(record.bestLapMs) ? { bestLapMs: record.bestLapMs } : {}),
        };
    }
    return store;
  } catch {
    return {};
  }
}

const browserStorage = () => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

function save(storage: Storage | undefined, key: string, value: string): boolean {
  if (!storage) {
    noteStorageFailure();
    return false;
  }
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    noteStorageFailure();
    return false;
  }
}

export function readBest(
  key: RecordKey,
  storage = browserStorage(),
): BestRecord | undefined {
  return load(storage)[keyOf(key)];
}

const trackOrder = new Map(kartTrackCatalogue.map((t, i) => [t.id, i]));
const speedOrder = new Map(kartSpeedClasses.map((c, i) => [c, i]));
const validTracks = new Set<string>(kartTrackCatalogue.map((t) => t.id));
const validClasses = new Set<string>(kartSpeedClasses);
const validModes = new Set<string>(["race", "grandPrix", "timeTrial"]);

export type StoredBest = {
  key: string;
  trackId: KartTrackId;
  name: string;
  mode: PracticeMode | "legacy";
  laps: KartLaps;
  speedClass: KartSpeedClass;
  best: BestRecord;
  items?: RoomSettings["items"];
  cpu?: number;
  cpuLevel?: RoomSettings["cpuLevel"];
};

function parseRecordKey(key: string): Omit<StoredBest, "best"> | null {
  const parts = key.split(":");
  if (parts[0] === rulesVersion && parts.length >= 5) {
    const [, mode, trackId, lapsRaw, speedClass] = parts;
    const laps = Number(lapsRaw);
    if (
      !validModes.has(mode) ||
      !validTracks.has(trackId) ||
      !(laps === 1 || laps === 2 || laps === 3) ||
      !validClasses.has(speedClass)
    )
      return null;
    const base = {
      key,
      trackId: trackId as KartTrackId,
      name: kartTrackName(trackId as KartTrackId),
      mode: mode as PracticeMode,
      laps: laps as KartLaps,
      speedClass: speedClass as KartSpeedClass,
    };
    if (mode === "timeTrial") return base;
    const items = parts[5] as RoomSettings["items"] | undefined;
    const cpu = parts[6] !== undefined ? Number(parts[6]) : undefined;
    const cpuLevel = parts[7] as RoomSettings["cpuLevel"] | undefined;
    return {
      ...base,
      ...(items ? { items } : {}),
      ...(Number.isInteger(cpu) ? { cpu } : {}),
      ...(cpuLevel && parts[7] !== "none" ? { cpuLevel } : {}),
    };
  }
  // Legacy mixed-rules key: <trackId>:<laps>[:<speedClass>]
  if (parts.length === 2 || parts.length === 3) {
    const [trackId, lapsRaw, speedClass = "100"] = parts;
    const laps = Number(lapsRaw);
    if (
      !validTracks.has(trackId) ||
      !(laps === 1 || laps === 2 || laps === 3) ||
      !validClasses.has(speedClass)
    )
      return null;
    return {
      key,
      trackId: trackId as KartTrackId,
      name: kartTrackName(trackId as KartTrackId),
      mode: "legacy",
      laps: laps as KartLaps,
      speedClass: speedClass as KartSpeedClass,
    };
  }
  return null;
}

/** All saved personal bests across tracks, classes and modes. */
export function listAllBests(storage = browserStorage()): StoredBest[] {
  const store = load(storage);
  const items: StoredBest[] = [];
  for (const [key, best] of Object.entries(store)) {
    const parsed = parseRecordKey(key);
    if (parsed) items.push({ ...parsed, best });
  }
  return items.sort(
    (a, b) =>
      (trackOrder.get(a.trackId) ?? 99) - (trackOrder.get(b.trackId) ?? 99) ||
      (speedOrder.get(a.speedClass) ?? 99) - (speedOrder.get(b.speedClass) ?? 99) ||
      a.laps - b.laps ||
      a.mode.localeCompare(b.mode),
  );
}

/** Removes all locally saved personal bests and ghosts. */
export function clearAllBests(storage = browserStorage()): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(storageKey);
    const ghostKeys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k?.startsWith("kart-party:ghost:")) ghostKeys.push(k);
    }
    for (const k of ghostKeys) storage.removeItem(k);
    return true;
  } catch {
    noteStorageFailure();
    return false;
  }
}

/** Comparable trials listed in course, class and lap-count order. */
export function listTimeTrialBests(storage = browserStorage()) {
  const store = load(storage);
  return kartTrackCatalogue.flatMap(({ id: trackId, name }) =>
    kartSpeedClasses.flatMap((speedClass) =>
      ([1, 2, 3] as const).flatMap((laps) => {
        const key = { mode: "timeTrial", trackId, laps, speedClass } as const;
        const best = store[keyOf(key)];
        return best ? [{ ...key, name, best }] : [];
      }),
    ),
  );
}

/** Saves a finished time and its fastest lap where they beat the stored bests. */
export function recordBest(
  key: RecordKey,
  timeMs: number,
  at: number,
  storage = browserStorage(),
  lapsMs: readonly number[] = [],
): { best: BestRecord; improved: boolean; lapImproved: boolean } {
  const store = load(storage);
  const previous = store[keyOf(key)];
  const fastestLap = lapsMs.length ? Math.min(...lapDurations(lapsMs)) : undefined;
  const improved = !previous || timeMs < previous.timeMs;
  const lapImproved =
    fastestLap !== undefined &&
    (previous?.bestLapMs === undefined || fastestLap < previous.bestLapMs);
  if (!improved && !lapImproved) return { best: previous!, improved, lapImproved };
  const bestLapMs = lapImproved ? fastestLap : previous?.bestLapMs;
  const best: BestRecord = {
    timeMs: improved ? timeMs : previous!.timeMs,
    at: improved ? at : previous!.at,
    ...(bestLapMs !== undefined ? { bestLapMs } : {}),
  };
  store[keyOf(key)] = best;
  save(storage, storageKey, JSON.stringify(store));
  return { best, improved, lapImproved };
}

const ghostKey = (key: RecordKey) => `kart-party:ghost:${keyOf(key)}`;

/** The ghost of the best run on this course, lap count and class, if one was saved. */
export function readGhost(
  key: RecordKey,
  storage = browserStorage(),
): KartGhost | undefined {
  try {
    const raw = storage?.getItem(ghostKey(key));
    if (!raw) return undefined;
    const parsed = kartGhostSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export function saveGhost(ghost: KartGhost, storage = browserStorage()): boolean {
  return save(
    storage,
    ghostKey({
      trackId: ghost.trackId,
      laps: ghost.laps as KartLaps,
      speedClass: ghost.speedClass,
      mode: "timeTrial",
    }),
    JSON.stringify(ghost),
  );
}

export function formatRaceTime(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const seconds = (ms % 60_000) / 1000;
  return minutes > 0
    ? `${minutes}:${seconds.toFixed(2).padStart(5, "0")}`
    : `${seconds.toFixed(2)}s`;
}

/** A signed gap such as "+0.42" or "−1.10", for splits against a ghost. */
export function formatGap(ms: number): string {
  const sign = ms > 0 ? "+" : ms < 0 ? "−" : "±";
  return `${sign}${(Math.abs(ms) / 1000).toFixed(2)}`;
}
