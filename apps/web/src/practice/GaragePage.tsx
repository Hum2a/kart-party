import { useState } from "react";
import { kartTrackName, type KartSpeedClass } from "@kart-party/game";
import { SoundButton } from "../audio/SoundSettings";
import { useMusic } from "../audio/use-music";
import { Button, LinkButton, Segmented } from "../ui/primitives";
import { UnlockList } from "../unlocks/UnlockViews";
import {
  buildProgressExport,
  clearAllProgress,
  formatDistance,
  formatDriftTime,
  readPersonalStats,
  readRecentRaces,
  winRatePercent,
} from "./progression";
import { formatRaceTime, listAllBests, type PracticeMode } from "./records";

type ClassFilter = "all" | KartSpeedClass;

const modeLabel: Record<PracticeMode | "legacy", string> = {
  timeTrial: "Time Trial",
  race: "Single race",
  grandPrix: "Grand Prix",
  legacy: "Mixed rules",
};

function placeLabel(place: number | undefined, timeMs: number | null): string {
  if (timeMs === null || place === undefined) return "DNF";
  if (place === 1) return "1st";
  if (place === 2) return "2nd";
  if (place === 3) return "3rd";
  return `${place}th`;
}

export function GaragePage() {
  useMusic("menu");
  const [classFilter, setClassFilter] = useState<ClassFilter>("all");
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);

  // Re-read after a local clear so all sections update immediately.
  void revision;
  const stats = readPersonalStats();
  const winRate = winRatePercent(stats);
  const recent = readRecentRaces();
  const allBests = listAllBests();
  const filteredBests =
    classFilter === "all"
      ? allBests
      : allBests.filter((entry) => entry.speedClass === classFilter);

  const counters = [
    ["Races finished", stats.racesFinished],
    ["Races won", stats.racesWon],
    ["Win rate", winRate === null ? "—" : `${winRate}%`],
    ["Distance driven", formatDistance(stats.distanceMetres)],
    ["Drift time", formatDriftTime(stats.driftTimeMs)],
    ["Cups finished", stats.cupsFinished],
    ["Cups won", stats.cupsWon],
    ["Charged drifts", stats.chargedDrifts],
    ["Item hits landed", stats.itemHits],
  ] as const;

  const milestones = [
    ["Finish your first race", stats.racesFinished, 1],
    ["Charge 10 drifts", stats.chargedDrifts, 10],
    ["Land 5 item hits", stats.itemHits, 5],
    ["Win a cup against rivals", stats.cupsWon, 1],
  ] as const;

  const handleExport = () => {
    const payload = buildProgressExport();
    const json = JSON.stringify(payload, null, 2);
    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `kart-party-stats-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice("Stats exported as JSON.");
    } catch {
      setNotice("Could not export stats on this browser.");
    }
  };

  const handleClear = () => {
    const ok = clearAllProgress();
    setConfirmClear(false);
    setRevision((n) => n + 1);
    setNotice(
      ok
        ? "Cleared local solo stats, recent races and personal bests."
        : "Could not clear all saved records on this device.",
    );
  };

  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 pb-16 pt-8">
      <header className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <LinkButton to="/" variant="secondary" className="min-h-10 px-3 text-base">
              ← Home
            </LinkButton>
            <LinkButton
              to="/practice"
              variant="secondary"
              className="min-h-10 px-3 text-base"
            >
              Practise solo
            </LinkButton>
          </div>
          <SoundButton />
        </div>
        <h1 className="wordmark text-4xl sm:text-5xl">Garage &amp; Stats</h1>
        <p className="text-muted">
          Personal bests, career totals, recent races and earned unlocks — stored only
          in this browser.
        </p>
      </header>

      <section className="panel grid gap-4 p-5" aria-labelledby="totals-heading">
        <h2 id="totals-heading" className="wordmark text-2xl">
          Career totals
        </h2>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {counters.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-line/70 p-3">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="text-2xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="panel grid gap-4 p-5" aria-labelledby="bests-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="bests-heading" className="wordmark text-2xl">
            Personal bests
          </h2>
          <Segmented
            label="Speed class"
            value={classFilter}
            onChange={setClassFilter}
            options={[
              { value: "all", label: "All" },
              { value: "50", label: "50cc" },
              { value: "100", label: "100cc" },
              { value: "150", label: "150cc" },
            ]}
          />
        </div>
        {filteredBests.length ? (
          <ul className="grid gap-2">
            {filteredBests.map((entry) => (
              <li
                key={entry.key}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line/50 pb-2 last:border-b-0 last:pb-0"
              >
                <span>
                  <strong>{entry.name}</strong> · {modeLabel[entry.mode]} ·{" "}
                  {entry.speedClass}cc · {entry.laps}{" "}
                  {entry.laps === 1 ? "lap" : "laps"}
                </span>
                <span className="tabular-nums">
                  <strong>{formatRaceTime(entry.best.timeMs)}</strong>
                  {entry.best.bestLapMs !== undefined ? (
                    <span className="text-sm text-muted">
                      {" "}
                      · best lap {formatRaceTime(entry.best.bestLapMs)}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">
            {allBests.length
              ? `No saved personal bests at ${classFilter}cc yet.`
              : "Finish a practice race or Time Trial to record your first personal best."}
          </p>
        )}
      </section>

      <section className="panel grid gap-4 p-5" aria-labelledby="recent-heading">
        <h2 id="recent-heading" className="wordmark text-2xl">
          Recent races
        </h2>
        {recent.length ? (
          <ul className="grid gap-2">
            {recent.map((race, index) => (
              <li
                key={`${race.at}-${index}`}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line/50 pb-2 last:border-b-0 last:pb-0"
              >
                <span>
                  <strong>{kartTrackName(race.trackId)}</strong> ·{" "}
                  {modeLabel[race.mode]} · {race.speedClass}cc · {race.laps}{" "}
                  {race.laps === 1 ? "lap" : "laps"}
                </span>
                <span className="text-sm tabular-nums text-muted">
                  <strong className="text-foreground">
                    {placeLabel(race.place, race.timeMs)}
                  </strong>
                  {race.timeMs !== null ? ` · ${formatRaceTime(race.timeMs)}` : ""} ·{" "}
                  {formatDistance(race.distanceMetres)} · drift{" "}
                  {formatDriftTime(race.driftTimeMs)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">No solo races recorded on this device yet.</p>
        )}
      </section>

      <section className="panel grid gap-4 p-5" aria-labelledby="unlocks-heading">
        <h2 id="unlocks-heading" className="wordmark text-2xl">
          Achievements &amp; unlocks
        </h2>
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
        <h3 className="font-bold">Paint and driver unlocks</h3>
        <UnlockList />
      </section>

      <section className="panel grid gap-3 p-5" aria-labelledby="data-heading">
        <h2 id="data-heading" className="wordmark text-2xl">
          Local data
        </h2>
        <p className="text-muted">
          Export your stats, personal bests and unlocks as JSON, or clear solo stats and
          records from this browser.
        </p>
        {notice ? (
          <p role="status" className="font-bold text-highlight">
            {notice}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={handleExport}>
            Export stats (JSON)
          </Button>
          {confirmClear ? (
            <>
              <Button variant="danger" onClick={handleClear}>
                Confirm clear stats
              </Button>
              <Button variant="secondary" onClick={() => setConfirmClear(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setConfirmClear(true)}>
              Clear local stats
            </Button>
          )}
        </div>
      </section>
    </main>
  );
}
