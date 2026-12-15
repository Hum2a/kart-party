const lastSetupKey = "kart-party:last-setup";
const modes = new Set(["race", "timeTrial", "grandPrix"]);

/** Reads the player's last practice summary without pulling extra chunks into HomePage. */
export function readLastSetupSummary(): string | null {
  try {
    const raw = localStorage.getItem(lastSetupKey);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Record<string, unknown> | null;
    if (!saved || typeof saved !== "object" || saved.version !== 1) return null;
    if (typeof saved.mode !== "string" || !modes.has(saved.mode)) return null;
    return typeof saved.summary === "string" && saved.summary.length > 0
      ? saved.summary
      : null;
  } catch {
    return null;
  }
}
