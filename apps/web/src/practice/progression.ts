type PersonalStats = {
  racesFinished: number;
  racesWon: number;
  cupsFinished: number;
  cupsWon: number;
  chargedDrifts: number;
  itemHits: number;
};

const empty: PersonalStats = {
  racesFinished: 0,
  racesWon: 0,
  cupsFinished: 0,
  cupsWon: 0,
  chargedDrifts: 0,
  itemHits: 0,
};
const counters = Object.keys(empty) as (keyof PersonalStats)[];
const key = "kart-party:solo-stats";

export function readPersonalStats(): PersonalStats {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (saved?.version !== 1) return empty;
    const stats = { ...empty };
    for (const counter of counters) {
      const value = saved.stats?.[counter];
      if (Number.isSafeInteger(value) && value >= 0) stats[counter] = value;
    }
    return stats;
  } catch {
    return empty;
  }
}

export function recordPersonalStats(change: Partial<PersonalStats>) {
  const stats = { ...readPersonalStats() };
  for (const counter of counters) stats[counter] += change[counter] ?? 0;
  try {
    localStorage.setItem(key, JSON.stringify({ version: 1, stats }));
  } catch {
    // The race and existing data remain usable if this browser refuses a save.
  }
}
