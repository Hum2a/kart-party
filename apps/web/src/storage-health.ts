import { useSyncExternalStore } from "react";

/**
 * One storage-health check for the whole app (#10). Private browsing and a
 * full quota used to fail silently, so records and unlocks vanished without
 * the player being told. The probe runs once at start; any later save failure
 * reported through noteStorageFailure flips the same flag.
 */
export type StorageHealth = "ok" | "blocked";

const probeKey = "kart-party:storage-probe";
let health: StorageHealth | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function checkStorage(
  storage:
    Pick<Storage, "setItem" | "removeItem"> | null | undefined = safeLocalStorage(),
): StorageHealth {
  if (!storage) return "blocked";
  try {
    storage.setItem(probeKey, "1");
    storage.removeItem(probeKey);
    return "ok";
  } catch {
    return "blocked";
  }
}

function safeLocalStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function storageHealth(): StorageHealth {
  health ??= checkStorage();
  return health;
}

/** Called by save paths when a write fails after the start-up probe passed. */
export function noteStorageFailure() {
  if (health === "blocked") return;
  health = "blocked";
  notify();
}

export function useStorageHealth(): StorageHealth {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    storageHealth,
    () => "ok" as const,
  );
}

/** Friendly names for everything Kart Party keeps on this device. */
const storedLabels: [prefix: string, label: string][] = [
  ["kart-party-settings", "Settings"],
  ["kart-party:bests", "Best times"],
  ["kart-party:ghost:", "Ghost recordings"],
  ["kart-party:solo-stats", "Solo statistics"],
  ["kart-party-unlocks", "Unlocks"],
  ["kart-party:practice-cup", "Grand Prix in progress"],
  ["kart-party:practice-preferences", "Practice choices"],
  ["kart-party:name", "Your name"],
  ["kart-party:driver", "Your driver"],
  ["kart-party:paint", "Your kart paint"],
  ["kart-party:audio", "Sound choices"],
  ["kart-party:release-seen:", "What's-new marker"],
  ["kart-party:device", "Leaderboard device ID"],
  ["kart-party:muted-names", "Muted racers"],
  ["kart-party:daily-done", "Daily challenge streak"],
  ["kart-party:body", "Your kart body"],
];

export type StoredItem = { label: string; bytes: number };

export function storedSummary(
  storage: Storage | undefined = safeLocalStorage(),
): StoredItem[] {
  if (!storage) return [];
  const byLabel = new Map<string, number>();
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !key.startsWith("kart-party")) continue;
      const label =
        storedLabels.find(([prefix]) => key.startsWith(prefix))?.[1] ?? "Other data";
      const bytes = (storage.getItem(key)?.length ?? 0) * 2;
      byLabel.set(label, (byLabel.get(label) ?? 0) + bytes);
    }
  } catch {
    return [];
  }
  return [...byLabel.entries()]
    .map(([label, bytes]) => ({ label, bytes }))
    .sort((a, b) => b.bytes - a.bytes);
}

/** Remove everything Kart Party stored on this device. Returns keys removed. */
export function clearStoredData(
  storage: Storage | undefined = safeLocalStorage(),
): number {
  if (!storage) return 0;
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith("kart-party")) keys.push(key);
    }
    keys.forEach((key) => storage.removeItem(key));
  } catch {
    return 0;
  }
  return keys.length;
}

/** Test seam: forget the cached probe result. */
export function resetStorageHealthForTests() {
  health = undefined;
}
