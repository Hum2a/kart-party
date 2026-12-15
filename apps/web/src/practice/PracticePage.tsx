import { usePreloadRaceChunk } from "../kart/preload-race";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link, useSearchParams } from "react-router";
import {
  grandPrixDone,
  grandPrixCanCelebrate,
  grandPrixNextTrack,
  grandPrixTable,
  kartCup,
  kartTrackId,
  kartTrackName,
  lapDurations,
  type GrandPrixState,
  type KartTrackId,
  type RaceResult,
} from "@kart-party/game";
import { Button, LinkButton } from "../ui/primitives";
import { ResultsTable } from "../race/ResultsTable";
import { GrandPrixTable, Podium } from "../race/GrandPrixTable";
import { RaceView, type RaceActions } from "../race/RaceView";
import { PodiumStage } from "../race/PodiumStage";
import { UnlockNotice } from "../unlocks/UnlockViews";
import { useGrandPrixUnlocks } from "../unlocks/unlocks";
import { podiumFromTable, podiumPlaces } from "../kart/podium";
import { useLocalRace, practicePlayerId, type PracticeSetup } from "./local-race";
import { formatGap, formatRaceTime } from "./records";
import {
  clearSavedCup,
  readSavedCup,
  writeSavedCup,
  type SavedCup,
} from "./persistence";
import { recordPersonalStats, recordRecentRace } from "./progression";
import { usePrefersReducedMotion } from "../anim/use-reduced-motion";
import { useMusic } from "../audio/use-music";
import { playSfx } from "../audio/sfx";
import {
  PracticeSetupForm,
  QuickPractice,
  dailyPlan,
  lastPracticePlan,
  quickPlan,
  type PracticePlan,
} from "./practice-setup";

function initialPracticePlan(search: URLSearchParams): PracticePlan | null {
  if (search.get("quick") === "1" && search.get("go") === "1") return quickPlan();
  if (search.get("daily") && search.get("go") === "1")
    return dailyPlan(search.get("daily")!);
  if (search.get("resume") === "1") return lastPracticePlan();
  return null;
}

export function PracticePage() {
  usePreloadRaceChunk();
  const [search, setSearch] = useSearchParams();
  const [savedCup, setSavedCup] = useState(readSavedCup);
  const [initial] = useState(() => initialPracticePlan(search));
  const [plan, setPlan] = useState<PracticePlan | null>(() => initial);
  const [cupNotice, setCupNotice] = useState("");
  const [run, setRun] = useState(0);
  const [grandPrix, setGrandPrix] = useState<GrandPrixState | null>(() => {
    if (!initial || initial.mode !== "grandPrix") return null;
    if (
      savedCup.status === "ready" &&
      !grandPrixDone(savedCup.value.cup) &&
      savedCup.value.cup.cupId === initial.cupId
    ) {
      return savedCup.value.cup;
    }
    return { cupId: initial.cupId, races: [] };
  });
  // The track is fixed when a race starts, so the table updating cannot change it.
  const [trackId, setTrackId] = useState<KartTrackId>(() =>
    grandPrix
      ? (grandPrixNextTrack(grandPrix) ?? initial!.setup.trackId)
      : (initial?.setup.trackId ?? kartTrackId),
  );
  const begin = (next: GrandPrixState | null, fallback: KartTrackId) => {
    setGrandPrix(next);
    setTrackId(next ? (grandPrixNextTrack(next) ?? fallback) : fallback);
    setRun((n) => n + 1);
  };
  const saveCup = (setup: PracticeSetup, cup: GrandPrixState) => {
    const value = { setup, cup };
    setSavedCup({ status: "ready", value });
    setCupNotice(writeSavedCup(value) ? "" : "Could not save this cup on this device.");
  };
  const start = (value: PracticePlan) => {
    setPlan(value);
    const cup = value.mode === "grandPrix" ? { cupId: value.cupId, races: [] } : null;
    if (cup) saveCup(value.setup, cup);
    begin(cup, value.setup.trackId);
  };
  const resumeCup = ({ setup, cup }: SavedCup) => {
    setPlan({ mode: "grandPrix", setup, cupId: cup.cupId });
    begin(cup, setup.trackId);
  };
  const clearCup = () => {
    setSavedCup({ status: "empty" });
    setCupNotice(
      clearSavedCup() ? "" : "Could not remove the saved cup from this device.",
    );
  };
  if (!plan)
    return search.get("quick") === "1" ? (
      <QuickPractice onStart={() => start(quickPlan())} />
    ) : search.get("daily") ? (
      <QuickPractice
        daily={search.get("daily")!}
        onStart={() => start(dailyPlan(search.get("daily")!))}
      />
    ) : (
      <PracticeSetupForm
        onStart={start}
        savedCup={savedCup}
        cupNotice={cupNotice}
        onResumeCup={resumeCup}
        onClearCup={clearCup}
      />
    );
  return (
    <PracticeRace
      key={run}
      setup={{ ...plan.setup, trackId }}
      run={run}
      grandPrix={grandPrix}
      showSplits={plan.showSplits !== false}
      cupNotice={cupNotice}
      onFinished={(results) => {
        const dailyDate = search.get("daily");
        if (dailyDate) {
          try {
            const done = JSON.parse(
              localStorage.getItem("kart-party:daily-done") ?? "[]",
            ) as string[];
            if (!done.includes(dailyDate))
              localStorage.setItem(
                "kart-party:daily-done",
                JSON.stringify([...done, dailyDate]),
              );
          } catch {
            // Storage unavailable; the streak simply does not persist.
          }
        }
        if (!grandPrix || grandPrixDone(grandPrix)) return;
        const next = { ...grandPrix, races: [...grandPrix.races, results] };
        setGrandPrix(next);
        saveCup(plan.setup, next);
      }}
      onAgain={() => {
        if (grandPrix && grandPrixDone(grandPrix)) start(plan);
        else setRun((n) => n + 1);
      }}
      onNext={() => begin(grandPrix, plan.setup.trackId)}
      onChange={() => {
        setPlan(null);
        if (
          search.has("quick") ||
          search.has("daily") ||
          search.has("resume") ||
          search.has("go")
        )
          setSearch({}, { replace: true });
      }}
    />
  );
}

function PracticeRace({
  setup,
  run,
  grandPrix,
  showSplits,
  cupNotice,
  onFinished,
  onAgain,
  onNext,
  onChange,
}: {
  setup: PracticeSetup;
  run: number;
  grandPrix: GrandPrixState | null;
  showSplits: boolean;
  cupNotice: string;
  onFinished: (results: RaceResult[]) => void;
  onAgain: () => void;
  onNext: () => void;
  onChange: () => void;
}) {
  const reduced = usePrefersReducedMotion();
  const local = useLocalRace(setup, run);
  const actions = useMemo<RaceActions>(
    () => ({
      input: local.onInput,
      item: local.useItem,
      recover: local.recover,
    }),
    [local.onInput, local.useItem, local.recover],
  );
  const drivers = useMemo(
    () =>
      new Map([
        [practicePlayerId, { style: setup.driver, paint: setup.paint }],
        ["ghost-best", { style: setup.driver, paint: "snow" as const }],
      ]),
    [setup.driver, setup.paint],
  );
  const outcome = local.outcome;
  const self = local.race.participants.find(
    (driver) => driver.playerId === practicePlayerId,
  );
  const progress = useRef({
    charged: false,
    chargedDrifts: 0,
    driftTimeMs: 0,
    distanceMetres: 0,
    lastElapsedMs: -1,
    lastPos: null as { x: number; z: number } | null,
    itemHits: new Set<number>(),
  });
  const recorded = useRef(false);
  useEffect(() => {
    const current = progress.current;
    const charged = (self?.driftLevel ?? 0) > 0;
    if (charged && !current.charged) current.chargedDrifts++;
    current.charged = charged;
    if (self?.status === "RACING") {
      if (current.lastElapsedMs >= 0) {
        const dt = Math.max(0, local.race.elapsedMs - current.lastElapsedMs);
        if (self.drifting) current.driftTimeMs += dt;
      }
      if (current.lastPos) {
        const step = Math.hypot(self.x - current.lastPos.x, self.z - current.lastPos.z);
        if (Number.isFinite(step) && step <= 25) current.distanceMetres += step;
      }
      current.lastPos = { x: self.x, z: self.z };
      current.lastElapsedMs = local.race.elapsedMs;
    }
    const presentation = local.race.presentation;
    if (presentation?.version === 3) {
      for (const hit of presentation.items.hits ?? []) {
        if (hit.kind === "hit" && hit.by === practicePlayerId)
          current.itemHits.add(hit.eventId);
      }
    }
  }, [local.race, self]);
  useEffect(() => {
    if (!outcome || recorded.current) return;
    recorded.current = true;
    const result = outcome.results.find((row) => row.playerId === practicePlayerId);
    if (setup.record !== false) {
      const current = progress.current;
      const distanceMetres = Math.round(current.distanceMetres);
      const driftTimeMs = Math.round(current.driftTimeMs);
      if (result?.timeMs != null) {
        const hasRivals = outcome.results.length > 1;
        const rounds = grandPrix && [...grandPrix.races, outcome.results];
        const finishedCup = Boolean(
          grandPrix &&
          rounds?.length === kartCup(grandPrix.cupId).tracks.length &&
          rounds.every((round) =>
            round.some(
              (row) => row.playerId === practicePlayerId && row.timeMs !== null,
            ),
          ),
        );
        const cupWinner =
          finishedCup && rounds
            ? grandPrixTable(rounds).find((row) => row.playerId === practicePlayerId)
                ?.place === 1
            : false;
        recordPersonalStats({
          racesFinished: 1,
          racesWon: hasRivals && result.place === 1 ? 1 : 0,
          cupsFinished: finishedCup ? 1 : 0,
          cupsWon: hasRivals && cupWinner ? 1 : 0,
          chargedDrifts: current.chargedDrifts,
          itemHits: current.itemHits.size,
          distanceMetres,
          driftTimeMs,
        });
      } else {
        recordPersonalStats({
          chargedDrifts: current.chargedDrifts,
          itemHits: current.itemHits.size,
          distanceMetres,
          driftTimeMs,
        });
      }
      const lapsMs = self?.lapsMs ?? (self?.lapTimeMs != null ? [self.lapTimeMs] : []);
      const bestLapMs = lapsMs.length ? Math.min(...lapDurations(lapsMs)) : undefined;
      recordRecentRace({
        at: Date.now(),
        trackId: setup.trackId,
        mode: setup.mode ?? "race",
        laps: setup.laps,
        speedClass: setup.speedClass,
        place: result?.place,
        racers: outcome.results.length,
        timeMs: result?.timeMs ?? null,
        ...(bestLapMs !== undefined ? { bestLapMs } : {}),
        distanceMetres,
        driftTimeMs,
      });
    }
    onFinished(outcome.results);
  }, [grandPrix, onFinished, outcome, self, setup]);
  const cup = grandPrix ? kartCup(grandPrix.cupId) : undefined;
  const table = grandPrix ? grandPrixTable(grandPrix.races) : [];
  const finalRace = Boolean(grandPrix && grandPrixDone(grandPrix));
  const ownStanding = table.find((row) => row.playerId === practicePlayerId);
  // A finished Grand Prix may unlock paints and drivers on this device.
  const freshUnlocks = useGrandPrixUnlocks(
    outcome && grandPrix && finalRace
      ? {
          key: `${grandPrix.cupId}:${outcome.results.map((row) => `${row.playerId}=${row.timeMs}`).join(",")}`,
          cupId: grandPrix.cupId,
          place: grandPrixCanCelebrate(ownStanding) ? ownStanding?.place : undefined,
        }
      : null,
  );
  // A finished cup gets its own theme and a fanfare.
  const celebrating = Boolean(outcome && finalRace);
  useMusic(celebrating ? "podium" : null);
  useEffect(() => {
    if (celebrating) playSfx("podium");
  }, [celebrating]);
  const nextTrack = grandPrix ? grandPrixNextTrack(grandPrix) : undefined;
  const pauseButton = useRef<HTMLButtonElement>(null);
  const pauseDialog = useRef<HTMLDialogElement>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const dialog = pauseDialog.current;
    if (!dialog) return;
    if (local.paused && !dialog.open) {
      dialog.showModal();
      resumeButton.current?.focus();
    } else if (!local.paused && dialog.open) {
      dialog.close();
      pauseButton.current?.focus();
    }
  }, [local.paused]);
  useEffect(() => {
    if (outcome) resultsHeading.current?.focus();
  }, [outcome]);
  const splits = self?.lapsMs ?? (self?.lapTimeMs ? [self.lapTimeMs] : []);
  const lastSplit = local.split && splits[local.split.lap - 1];
  const splitVisible =
    showSplits && lastSplit !== undefined && local.race.elapsedMs - lastSplit < 3_000;
  const trialResult = outcome?.results.find((row) => row.playerId === practicePlayerId);
  const recap =
    local.race.presentation?.version !== 2
      ? local.race.presentation?.recap?.drivers.find(
          (driver) => driver.playerId === practicePlayerId,
        )
      : undefined;
  const offerSchool =
    outcome && (trialResult?.timeMs === null || (recap?.recoveries ?? 0) >= 2);
  return (
    <div className="relative">
      <div inert={Boolean(outcome)}>
        <RaceView
          stage={local.stage}
          race={local.race}
          actions={actions}
          drivers={drivers}
          footer={<p className="text-muted">Results are coming up…</p>}
        />
      </div>
      {cup && local.stage.phase !== "done" ? (
        <p
          className="practice-round panel px-3 py-1.5 text-sm font-bold"
          aria-live="polite"
        >
          {cup.name} · Race {(grandPrix?.races.length ?? 0) + 1} of {cup.tracks.length}
        </p>
      ) : null}
      <AnimatePresence>
        {!outcome && splitVisible && local.split ? (
          <motion.p
            key={`split-${local.split.lap}`}
            role="status"
            className={`practice-split panel px-4 py-2 text-xl font-black tabular-nums ${local.split.gapMs <= 0 ? "text-highlight" : "text-accent"}`}
            initial={{ opacity: 0, y: reduced ? 0 : -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            Lap {local.split.lap} {formatGap(local.split.gapMs)} vs{" "}
            {setup.useLegacyGhost ? "legacy ghost" : "ghost"}
          </motion.p>
        ) : null}
      </AnimatePresence>
      {local.stage.phase !== "done" ? (
        <div className="practice-menu">
          <Button
            ref={pauseButton}
            variant="secondary"
            className="min-h-10 px-3 text-base"
            aria-haspopup="dialog"
            onClick={() => local.pause(true)}
          >
            Pause
          </Button>
          <dialog
            ref={pauseDialog}
            className="practice-paused panel m-auto max-h-[calc(100dvh-2rem)] overflow-auto p-5 text-foreground backdrop:bg-background/70"
            aria-labelledby="practice-pause-heading"
            onCancel={(event) => {
              event.preventDefault();
              local.pause(false);
            }}
          >
            <div className="grid gap-3">
              <h2 id="practice-pause-heading" className="wordmark text-3xl">
                Paused
              </h2>
              <Button ref={resumeButton} onClick={() => local.pause(false)}>
                Resume
              </Button>
              <Button variant="secondary" onClick={onAgain}>
                Restart race
              </Button>
              <Button variant="secondary" onClick={onChange}>
                Quit to setup
              </Button>
              <p className="text-sm text-muted">
                Controls: steer, accelerate, brake, hold Drift through bends and release
                for a boost. Press Drift in the air for a trick. Full remapping and
                assists are in Settings.
              </p>
              <LinkButton to="/settings" variant="secondary">
                Quick settings
              </LinkButton>
            </div>
          </dialog>
        </div>
      ) : null}
      <AnimatePresence>
        {outcome ? (
          <motion.div
            key="results-backdrop"
            className="practice-results-backdrop"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.12 : 0.3 }}
          />
        ) : null}
        {outcome ? (
          <motion.section
            key="results"
            className="practice-results panel grid gap-4 p-5"
            initial={{ opacity: 0, y: reduced ? 0 : 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              reduced
                ? { duration: 0.15 }
                : { type: "spring", stiffness: 300, damping: 28 }
            }
            aria-labelledby="practice-results-heading"
          >
            <h2
              id="practice-results-heading"
              className="wordmark text-3xl"
              tabIndex={-1}
              ref={resultsHeading}
            >
              {finalRace ? "Grand Prix complete" : "Results"}
            </h2>
            {cupNotice ? <p role="status">{cupNotice}</p> : null}
            <PodiumStage
              places={
                finalRace ? podiumFromTable(table) : podiumPlaces(outcome.results)
              }
              drivers={drivers}
              fallback={
                finalRace ? <Podium table={table} selfId={practicePlayerId} /> : null
              }
            />
            <UnlockNotice ids={freshUnlocks} />
            {!grandPrix && outcome.best ? (
              <p
                className={outcome.improved ? "font-bold text-highlight" : "text-muted"}
              >
                {outcome.improved
                  ? `New personal best: ${formatRaceTime(outcome.best.timeMs)}`
                  : `Personal best: ${formatRaceTime(outcome.best.timeMs)}`}
                {outcome.best.bestLapMs
                  ? ` · ${outcome.lapImproved ? "new " : ""}best lap ${formatRaceTime(outcome.best.bestLapMs)}`
                  : ""}
                {outcome.ghostSaved ? " · ghost saved" : ""}
              </p>
            ) : null}
            {outcome.ghostSaveFailed ? (
              <p role="status" className="text-muted">
                Could not save a ghost for this run.
              </p>
            ) : null}
            {setup.mode === "timeTrial" && showSplits && splits.length ? (
              <ol
                className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums"
                aria-label="Lap times"
              >
                {lapDurations(splits).map((time, index) => (
                  <li key={index}>
                    Lap {index + 1} {formatRaceTime(time)}
                  </li>
                ))}
              </ol>
            ) : null}
            {offerSchool ? (
              <Link to="/school" className="w-fit underline">
                Practise with driving school
              </Link>
            ) : null}
            {grandPrix ? (
              <GrandPrixTable
                cupId={grandPrix.cupId}
                table={table}
                round={grandPrix.races.length}
                selfId={practicePlayerId}
              />
            ) : (
              <ResultsTable results={outcome.results} selfId={practicePlayerId} />
            )}
            <div className="flex flex-wrap gap-2">
              {grandPrix && !finalRace && nextTrack ? (
                <Button onClick={onNext}>Next race: {kartTrackName(nextTrack)}</Button>
              ) : (
                <Button onClick={onAgain}>
                  {grandPrix ? "New Grand Prix" : "Race again"}
                </Button>
              )}
              <Button variant="secondary" onClick={onChange}>
                Change race
              </Button>
            </div>
          </motion.section>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
