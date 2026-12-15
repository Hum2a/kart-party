import {
  defaultRoomSettings,
  driverStyleSchema,
  kartCup,
  kartTrackId,
  kartTrackName,
  nicknameSchema,
  raceResultSchema,
  roomSettingsSchema,
  kartPaintSchema,
  type GrandPrixState,
  type KartCupId,
  type KartTrackId,
} from "@kart-party/game";
import type { RaceRules } from "../race/RaceOptions";
import type { PracticeSetup } from "./local-race";
import type { PracticeMode } from "./records";

export type PracticeDraft = {
  trackId: KartTrackId;
  cupId: KartCupId;
  rules: RaceRules;
  showGhost: boolean;
  showSplits: boolean;
};
export type LastPracticeSetup = PracticeDraft & {
  mode: PracticeMode;
};
type PracticePreferences = {
  mode: PracticeMode;
  drafts: Record<PracticeMode, PracticeDraft>;
};
export type SavedCup = { setup: PracticeSetup; cup: GrandPrixState };
type CupSave =
  { status: "empty" } | { status: "invalid" } | { status: "ready"; value: SavedCup };

export const practiceModes = ["race", "timeTrial", "grandPrix"] as const;
const preferencesKey = "kart-party:practice-preferences";
const lastSetupKey = "kart-party:last-setup";
const cupKey = "kart-party:practice-cup";
const version = 1;
const defaultRules: RaceRules = {
  laps: defaultRoomSettings.laps,
  cpu: defaultRoomSettings.cpu,
  cpuLevel: defaultRoomSettings.cpuLevel,
  items: defaultRoomSettings.items,
  speedClass: defaultRoomSettings.speedClass,
  mirror: defaultRoomSettings.mirror,
  weather: defaultRoomSettings.weather,
  bumping: defaultRoomSettings.bumping,
  itemFrequency: defaultRoomSettings.itemFrequency,
};
const defaultDraft = {
  trackId: kartTrackId,
  cupId: defaultRoomSettings.cupId,
  rules: defaultRules,
  showGhost: true,
  showSplits: true,
};
const defaultPreferences: PracticePreferences = {
  mode: "race",
  drafts: {
    race: defaultDraft,
    timeTrial: { ...defaultDraft, rules: { ...defaultRules, cpu: 0, items: "off" } },
    grandPrix: defaultDraft,
  },
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function read(key: string): unknown {
  const value = localStorage.getItem(key);
  return value === null ? null : JSON.parse(value);
}

function write(key: string, value: object): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function settingsFrom(value: unknown, rules: unknown, mode: "race" | "grandPrix") {
  const config = object(value);
  const rule = object(rules);
  return roomSettingsSchema.safeParse({
    trackId: config.trackId,
    cupId: config.cupId,
    mode,
    laps: rule.laps,
    cpu: rule.cpu,
    cpuLevel: rule.cpuLevel,
    items: rule.items,
    speedClass: rule.speedClass,
    mirror: rule.mirror,
    weather: rule.weather,
    bumping: rule.bumping,
    itemFrequency: rule.itemFrequency,
  });
}

export function readPracticePreferences(): PracticePreferences {
  try {
    const saved = object(read(preferencesKey));
    if (saved.version !== version) return defaultPreferences;
    const drafts = { ...defaultPreferences.drafts };
    const savedDrafts = object(saved.drafts);
    for (const mode of practiceModes) {
      const draft = object(savedDrafts[mode]);
      const parsed = settingsFrom(
        draft,
        draft.rules,
        mode === "grandPrix" ? mode : "race",
      );
      if (!parsed.success) continue;
      const { trackId, cupId, mode: _, ...rules } = parsed.data;
      drafts[mode] = {
        trackId,
        cupId,
        rules,
        showGhost: draft.showGhost !== false,
        showSplits: draft.showSplits !== false,
      };
    }
    const mode = practiceModes.find((mode) => mode === saved.mode) ?? "race";
    return { mode, drafts };
  } catch {
    return defaultPreferences;
  }
}

export function writePracticePreferences(preferences: PracticePreferences) {
  write(preferencesKey, { version, ...preferences });
}

export function readLastPracticeSetup(): LastPracticeSetup | null {
  try {
    const saved = object(read(lastSetupKey));
    if (saved.version !== version) return null;
    const mode = practiceModes.find((item) => item === saved.mode);
    if (!mode) return null;
    const parsed = settingsFrom(
      saved,
      saved.rules,
      mode === "grandPrix" ? mode : "race",
    );
    if (!parsed.success) return null;
    const { trackId, cupId, mode: _, ...rules } = parsed.data;
    return {
      mode,
      trackId,
      cupId,
      rules,
      showGhost: saved.showGhost !== false,
      showSplits: saved.showSplits !== false,
    };
  } catch {
    return null;
  }
}

function formatLastSetupSummary(setup: LastPracticeSetup): string {
  const target =
    setup.mode === "grandPrix"
      ? `${kartCup(setup.cupId).name} Grand Prix`
      : `${setup.mode === "timeTrial" ? "Time Trial" : "Single race"} · ${kartTrackName(setup.trackId)}`;
  return `${target} · ${setup.rules.laps} ${setup.rules.laps === 1 ? "lap" : "laps"} · ${setup.rules.speedClass}cc`;
}

export function writeLastPracticeSetup(setup: LastPracticeSetup): boolean {
  return write(lastSetupKey, {
    version,
    ...setup,
    summary: formatLastSetupSummary(setup),
  });
}

export function readSavedCup(): CupSave {
  try {
    const value = read(cupKey);
    if (value === null) return { status: "empty" };
    const saved = object(value);
    const setup = object(saved.setup);
    const cup = object(saved.cup);
    const parsed = settingsFrom({ ...setup, cupId: cup.cupId }, setup, "grandPrix");
    const name = nicknameSchema.safeParse(setup.name);
    const driver = driverStyleSchema.safeParse(setup.driver);
    const paint = kartPaintSchema.safeParse(setup.paint);
    if (
      saved.version !== version ||
      !parsed.success ||
      !name.success ||
      !driver.success ||
      !paint.success ||
      !Array.isArray(cup.races) ||
      cup.races.length > kartCup(parsed.data.cupId).tracks.length
    )
      return { status: "invalid" };
    const rounds = raceResultSchema.array().min(1).max(8).array().safeParse(cup.races);
    if (!rounds.success) return { status: "invalid" };
    const { cupId, ...rules } = parsed.data;
    return {
      status: "ready",
      value: {
        setup: {
          ...rules,
          mode: "grandPrix" as const,
          name: name.data,
          driver: driver.data,
          paint: paint.data,
        },
        cup: { cupId, races: rounds.data },
      },
    };
  } catch {
    return { status: "invalid" };
  }
}

export function writeSavedCup(value: SavedCup): boolean {
  return write(cupKey, { version, ...value });
}

export function clearSavedCup(): boolean {
  try {
    localStorage.removeItem(cupKey);
    return true;
  } catch {
    return false;
  }
}
