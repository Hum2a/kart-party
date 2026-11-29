const storageKey = (version: string) => `kart-party:release-seen:${version}`;
const seenThisSession = new Set<string>();

export function hasSeenRelease(version: string): boolean {
  if (seenThisSession.has(version)) return true;
  try {
    return localStorage.getItem(storageKey(version)) === "1";
  } catch {
    return false;
  }
}

export function markReleaseSeen(version: string): void {
  seenThisSession.add(version);
  try {
    localStorage.setItem(storageKey(version), "1");
  } catch {
    // Keep the notice read in this tab even when storage is unavailable.
  }
}
