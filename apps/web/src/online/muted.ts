import { normaliseNickname } from "@kart-party/game";

/**
 * Per-player mute for reactions and preset phrases (#103). Player IDs are
 * room-scoped, so mutes are kept by normalised display name on this device:
 * muting someone in one public room keeps them quiet in the next. It is a
 * local comfort setting only — the muted player is never told.
 */
const storageKey = "kart-party:muted-names";
const maxMuted = 100;

export function readMutedNames(storage: Storage | undefined = safeStorage()): string[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(storageKey) ?? "[]");
    return Array.isArray(parsed)
      ? parsed
          .filter((name): name is string => typeof name === "string")
          .slice(0, maxMuted)
      : [];
  } catch {
    return [];
  }
}

export function writeMutedNames(
  names: readonly string[],
  storage: Storage | undefined = safeStorage(),
): void {
  try {
    storage?.setItem(storageKey, JSON.stringify(names.slice(0, maxMuted)));
  } catch {
    // Unavailable storage only means the mute lasts for this visit.
  }
}

export const isMuted = (muted: readonly string[], name: string | undefined) =>
  name !== undefined && muted.includes(normaliseNickname(name));

export function toggleMuted(muted: readonly string[], name: string): string[] {
  const key = normaliseNickname(name);
  return muted.includes(key)
    ? muted.filter((entry) => entry !== key)
    : [...muted, key].slice(-maxMuted);
}

function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
