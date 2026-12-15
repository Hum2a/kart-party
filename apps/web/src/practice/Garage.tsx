import { LinkButton } from "../ui/primitives";
import { UnlockList } from "../unlocks/UnlockViews";
import {
  formatDistance,
  formatDriftTime,
  readPersonalStats,
  winRatePercent,
} from "./progression";
import { formatRaceTime, listTimeTrialBests } from "./records";

export function Garage() {
  const stats = readPersonalStats();
  const bests = listTimeTrialBests();
  const winRate = winRatePercent(stats);
  const counters = [
    ["Races finished", stats.racesFinished],
    ["Races won against rivals", stats.racesWon],
    ["Win rate", winRate === null ? "—" : `${winRate}%`],
    ["Distance driven", formatDistance(stats.distanceMetres)],
    ["Drift time", formatDriftTime(stats.driftTimeMs)],
    ["Cups finished", stats.cupsFinished],
    ["Cups won against rivals", stats.cupsWon],
    ["Charged drifts", stats.chargedDrifts],
    ["Item hits landed", stats.itemHits],
  ] as const;
  const milestones = [
    ["Finish your first race", stats.racesFinished, 1],
    ["Charge 10 drifts", stats.chargedDrifts, 10],
    ["Land 5 item hits", stats.itemHits, 5],
    ["Win a cup against rivals", stats.cupsWon, 1],
  ] as const;
  return (
    <details className="panel p-5">
      <summary className="wordmark cursor-pointer text-2xl">Garage</summary>
      <div className="mt-4 grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">Solo race stats</h3>
          <LinkButton
            to="/garage"
            variant="secondary"
            className="min-h-10 px-3 text-base"
          >
            Open full garage &amp; stats
          </LinkButton>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {counters.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <h3 className="font-bold">Achievements</h3>
        <ul className="grid gap-2">
          {milestones.map(([label, value, target]) => (
            <li
              key={label}
              className="flex flex-wrap items-baseline justify-between gap-2"
            >
              {label}
              <span className="text-sm text-muted">
                {value >= target ? "Earned" : `${value} of ${target}`}
              </span>
            </li>
          ))}
        </ul>
        <h3 className="font-bold">Clean Time Trial bests</h3>
        {bests.length ? (
          <ul className="grid gap-2">
            {bests.map(({ trackId, name, speedClass, laps, best }) => (
              <li
                key={`${trackId}:${speedClass}:${laps}`}
                className="flex flex-wrap justify-between gap-x-2"
              >
                <span>
                  {name} · {speedClass}cc · {laps} {laps === 1 ? "lap" : "laps"}
                </span>
                <strong className="tabular-nums">{formatRaceTime(best.timeMs)}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">Finish a Time Trial to add your first time.</p>
        )}
        <h3 className="font-bold">Paint and driver unlocks</h3>
        <UnlockList />
      </div>
    </details>
  );
}
