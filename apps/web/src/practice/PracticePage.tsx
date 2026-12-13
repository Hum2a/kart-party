import { usePreloadRaceChunk } from "../kart/preload-race";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link, useSearchParams } from "react-router";
import {
  dailyChallenge,
  grandPrixDone,
  grandPrixCanCelebrate,
  grandPrixNextTrack,
  grandPrixTable,
  kartCup,
  kartTrackId,
  kartTrackName,
  lapDurations,
  nicknameSchema,
  type DriverStyle,
  type GrandPrixState,
  type KartCupId,
  type KartBody,
  type KartPaint,
  type KartTrackId,
  type RaceResult,
} from "@kart-party/game";
import { Button, LinkButton, Segmented, TextField } from "../ui/primitives";
import { RaceOptions } from "../race/RaceOptions";
import {
  BodyPicker,
  CupPicker,
  DriverPicker,
  PaintPicker,
  TrackPicker,
} from "../race/pickers";
import { ResultsTable } from "../race/ResultsTable";
import { GrandPrixTable, Podium } from "../race/GrandPrixTable";
import { RaceView, type RaceActions } from "../race/RaceView";
import { PodiumStage } from "../race/PodiumStage";
import { UnlockNotice } from "../unlocks/UnlockViews";
import { useGrandPrixUnlocks } from "../unlocks/unlocks";
import { podiumFromTable, podiumPlaces } from "../kart/podium";
import {
  saveBody,
  saveDriver,
  saveName,
  savePaint,
  savedBody,
  savedDriver,
  savedName,
  savedPaint,
} from "../live/identity";
import { useLocalRace, practicePlayerId, type PracticeSetup } from "./local-race";
import {
  formatGap,
  formatRaceTime,
  readBest,
  readGhost,
  type PracticeMode,
} from "./records";
import {
  clearSavedCup,
  readPracticePreferences,
  readSavedCup,
  writePracticePreferences,
  writeSavedCup,
  type SavedCup,
} from "./persistence";
import { Garage } from "./Garage";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { boardFor } from "../api/leaderboard";
import { recordPersonalStats } from "./progression";
import { usePrefersReducedMotion } from "../anim/use-reduced-motion";
import { useMusic } from "../audio/use-music";
import { playSfx } from "../audio/sfx";
import { SoundButton } from "../audio/SoundSettings";

type PracticePlan = {
  mode: PracticeMode;
  cupId: KartCupId;
  showSplits?: boolean;
  /** Everything but the track, which a Grand Prix takes from its cup. */
  setup: PracticeSetup;
};

const quickPlan = (): PracticePlan => ({
  mode: "race",
  cupId: "starter-cup",
  setup: {
    mode: "race",
    name: savedName() || "Racer",
    driver: savedDriver() ?? "racer",
    paint: savedPaint() ?? "flame",
    trackId: kartTrackId,
    laps: 1,
    cpu: 3,
    cpuLevel: "easy",
    items: "off",
    speedClass: "50",
  },
});

const dailyPlan = (date: string): PracticePlan => {
  const daily = dailyChallenge(date);
  return {
    mode: "timeTrial",
    cupId: "starter-cup",
    setup: {
      mode: "timeTrial",
      name: savedName() || "Racer",
      driver: savedDriver() ?? "racer",
      paint: savedPaint() ?? "flame",
      body: savedBody() ?? "balanced",
      trackId: daily.trackId,
      laps: daily.laps,
      cpu: 0,
      cpuLevel: "normal",
      items: "off",
      speedClass: daily.speedClass,
      mirror: daily.mirror,
      weather: daily.weather,
    },
  };
};

export function PracticePage() {
  usePreloadRaceChunk();
  const [search, setSearch] = useSearchParams();
  const [plan, setPlan] = useState<PracticePlan | null>(null);
  const [savedCup, setSavedCup] = useState(readSavedCup);
  const [cupNotice, setCupNotice] = useState("");
  const [run, setRun] = useState(0);
  const [grandPrix, setGrandPrix] = useState<GrandPrixState | null>(null);
  // The track is fixed when a race starts, so the table updating cannot change it.
  const [trackId, setTrackId] = useState<KartTrackId>(kartTrackId);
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
        if (search.has("quick")) setSearch({}, { replace: true });
      }}
    />
  );
}

function QuickPractice({ onStart, daily }: { onStart: () => void; daily?: string }) {
  useMusic("menu");
  return (
    <main className="mx-auto grid max-w-xl gap-6 px-4 pb-16 pt-8">
      <LinkButton to="/" variant="secondary" className="justify-self-start">
        ← Home
      </LinkButton>
      <section className="panel grid gap-4 p-5">
        <h1 className="wordmark text-4xl">
          {daily ? "Daily challenge" : "Quick practice"}
        </h1>
        <p className="text-muted">
          {daily
            ? `Today's seeded time trial (${daily}). Same track and rules for everyone.`
            : "One lap of Party Ring at 50cc, with three easy rivals and no items."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onStart}>
            {daily ? "Start daily challenge" : "Start quick race"}
          </Button>
          <LinkButton to="/practice" variant="secondary">
            Choose race settings
          </LinkButton>
        </div>
        <Link to="/school" className="w-fit underline">
          Visit driving school
        </Link>
      </section>
    </main>
  );
}

function SavedCupPanel({
  saved,
  notice,
  onResume,
  onClear,
}: {
  saved: ReturnType<typeof readSavedCup>;
  notice: string;
  onResume: (saved: SavedCup) => void;
  onClear: () => void;
}) {
  if (saved.status === "empty") return notice ? <p role="status">{notice}</p> : null;
  if (saved.status === "invalid")
    return (
      <section className="panel grid gap-3 p-5">
        <h2 className="wordmark text-2xl">Saved Grand Prix unavailable</h2>
        <p className="text-muted">This saved cup could not be opened.</p>
        <Button variant="secondary" className="justify-self-start" onClick={onClear}>
          Clear saved cup
        </Button>
      </section>
    );
  const { value } = saved;
  const { cup } = value;
  const next = grandPrixNextTrack(cup);
  return (
    <section className="panel grid gap-3 p-5" aria-labelledby="practice-cup-heading">
      <h2 className="wordmark text-2xl" id="practice-cup-heading">
        Saved Grand Prix
      </h2>
      {cup.races.length ? (
        <GrandPrixTable
          cupId={cup.cupId}
          round={cup.races.length}
          table={grandPrixTable(cup.races)}
          selfId={practicePlayerId}
        />
      ) : (
        <p>{kartCup(cup.cupId).name}</p>
      )}
      {notice ? <p role="status">{notice}</p> : null}
      <div className="flex flex-wrap gap-2">
        {next ? (
          <Button onClick={() => onResume(value)}>
            Continue on {kartTrackName(next)}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onClear}>
          {next ? "Abandon saved cup" : "Clear finished cup"}
        </Button>
      </div>
    </section>
  );
}

function PracticeSetupForm({
  onStart,
  savedCup,
  cupNotice,
  onResumeCup,
  onClearCup,
}: {
  onStart: (plan: PracticePlan) => void;
  savedCup: ReturnType<typeof readSavedCup>;
  cupNotice: string;
  onResumeCup: (saved: SavedCup) => void;
  onClearCup: () => void;
}) {
  useMusic("menu");
  const [name, setName] = useState(() => savedName() || "Racer");
  const [driver, setDriver] = useState<DriverStyle>(() => savedDriver() ?? "racer");
  const [paint, setPaint] = useState<KartPaint>(() => savedPaint() ?? "flame");
  const [body, setBody] = useState<KartBody>(() => savedBody() ?? "balanced");
  const [preferences, setPreferences] = useState(readPracticePreferences);
  const { mode, drafts } = preferences;
  const { trackId, cupId, rules, showGhost, showSplits } = drafts[mode];
  const [useLegacyGhost, setUseLegacyGhost] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => writePracticePreferences(preferences), [preferences]);
  const updateDraft = (change: Partial<(typeof drafts)[PracticeMode]>) =>
    setPreferences((current) => ({
      ...current,
      drafts: {
        ...current.drafts,
        [mode]: { ...current.drafts[mode], ...change },
      },
    }));
  const timeTrial = mode === "timeTrial";
  const key = { ...rules, trackId, mode };
  const best = mode !== "grandPrix" ? readBest(key) : undefined;
  const ghost = timeTrial ? readGhost(key) : undefined;
  const previousBest =
    mode !== "grandPrix" ? readBest({ ...key, mode: undefined }) : undefined;
  const previousGhost = timeTrial ? readGhost({ ...key, mode: undefined }) : undefined;
  const hasActiveCup =
    savedCup.status === "ready" && !grandPrixDone(savedCup.value.cup);
  const blockedCup =
    mode === "grandPrix" && (hasActiveCup || savedCup.status === "invalid");
  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 pb-16 pt-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-4 flex items-center gap-3">
            <LinkButton to="/" variant="secondary" className="min-h-10 px-3 text-base">
              ← Home
            </LinkButton>
            <SoundButton />
          </div>
          <h1 className="wordmark text-4xl sm:text-5xl">Practice</h1>
          <p className="text-muted">
            A single race, a Grand Prix cup, or a time trial against your ghost.
          </p>
        </div>
        {mode !== "grandPrix" ? (
          <p className="text-sm text-muted" aria-live="polite">
            {best
              ? `Best on ${kartTrackName(trackId)}, ${rules.laps} ${rules.laps === 1 ? "lap" : "laps"}, ${rules.speedClass}cc: ${formatRaceTime(best.timeMs)}${best.bestLapMs ? ` · best lap ${formatRaceTime(best.bestLapMs)}` : ""}`
              : "No best time here yet."}
            {ghost ? " · Ghost ready" : ""}
            {previousBest ? (
              <span className="block">
                Legacy best (mixed rules) {formatRaceTime(previousBest.timeMs)}
              </span>
            ) : null}
          </p>
        ) : null}
      </header>
      <SavedCupPanel
        saved={savedCup}
        notice={cupNotice}
        onResume={onResumeCup}
        onClear={onClearCup}
      />
      <form
        className="panel grid gap-6 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (blockedCup) return;
          const parsed = nicknameSchema.safeParse(name);
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Choose a name.");
            return;
          }
          saveName(parsed.data);
          saveDriver(driver);
          savePaint(paint);
          saveBody(body);
          onStart({
            mode,
            cupId,
            showSplits,
            setup: {
              name: parsed.data,
              driver,
              paint,
              body,
              trackId,
              ...rules,
              ...(timeTrial ? { cpu: 0, cpuLevel: "normal", items: "off" } : {}),
              mode,
              showGhost,
              useLegacyGhost: timeTrial && Boolean(previousGhost) && useLegacyGhost,
            },
          });
        }}
      >
        <TextField
          label="Your name"
          value={name}
          maxLength={16}
          autoComplete="nickname"
          onChange={(event) => {
            setName(event.target.value);
            setError("");
          }}
          error={error}
        />
        <DriverPicker value={driver} onChange={setDriver} />
        <PaintPicker value={paint} onChange={setPaint} />
        <BodyPicker value={body} onChange={setBody} />
        <Segmented
          label="Mode"
          value={mode}
          onChange={(next) => setPreferences((current) => ({ ...current, mode: next }))}
          options={[
            { value: "race", label: "Single race" },
            { value: "timeTrial", label: "Time Trial" },
            { value: "grandPrix", label: "Grand Prix" },
          ]}
        />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            {mode !== "grandPrix" ? (
              <TrackPicker
                value={trackId}
                onChange={(next) => updateDraft({ trackId: next })}
              />
            ) : (
              <CupPicker
                value={cupId}
                onChange={(next) => updateDraft({ cupId: next })}
              />
            )}
          </motion.div>
        </AnimatePresence>
        <RaceOptions
          value={rules}
          onChange={(next) => updateDraft({ rules: next })}
          timeTrial={timeTrial}
        />
        {timeTrial ? (
          <fieldset className="grid gap-2">
            <legend className="font-bold">Time Trial display</legend>
            <p className="text-muted">Race on an empty circuit with items off.</p>
            <label className="flex min-h-8 items-center gap-2">
              <input
                type="checkbox"
                checked={showGhost}
                onChange={(event) => updateDraft({ showGhost: event.target.checked })}
              />
              Show ghost kart
            </label>
            <label className="flex min-h-8 items-center gap-2">
              <input
                type="checkbox"
                checked={showSplits}
                onChange={(event) => updateDraft({ showSplits: event.target.checked })}
              />
              Show lap splits
            </label>
            {previousGhost ? (
              <label className="flex min-h-8 items-center gap-2">
                <input
                  type="checkbox"
                  checked={useLegacyGhost}
                  onChange={(event) => setUseLegacyGhost(event.target.checked)}
                />
                Compare against legacy ghost (mixed rules)
              </label>
            ) : null}
          </fieldset>
        ) : null}
        {blockedCup ? (
          <p className="text-muted">
            Continue or clear the saved cup before starting another.
          </p>
        ) : null}
        <Button
          type="submit"
          className="justify-self-start px-10"
          disabled={blockedCup}
        >
          {mode === "grandPrix"
            ? "Start Grand Prix"
            : timeTrial
              ? "Start time trial"
              : "Start race"}
        </Button>
      </form>
      {timeTrial ? (
        <LeaderboardPanel
          board={boardFor(trackId, rules.laps, rules.speedClass)}
          name={name}
          ghost={ghost}
        />
      ) : null}
      <Garage />
    </main>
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
      finish: local.onFinish,
      item: local.useItem,
      recover: local.recover,
    }),
    [local.onInput, local.onFinish, local.useItem, local.recover],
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
    itemHits: new Set<number>(),
  });
  const recorded = useRef(false);
  useEffect(() => {
    const current = progress.current;
    const charged = (self?.driftLevel ?? 0) > 0;
    if (charged && !current.charged) current.chargedDrifts++;
    current.charged = charged;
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
    if (result?.timeMs != null) {
      const current = progress.current;
      const hasRivals = outcome.results.length > 1;
      const rounds = grandPrix && [...grandPrix.races, outcome.results];
      const finishedCup = Boolean(
        grandPrix &&
        rounds?.length === kartCup(grandPrix.cupId).tracks.length &&
        rounds.every((round) =>
          round.some((row) => row.playerId === practicePlayerId && row.timeMs !== null),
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
      });
    }
    onFinished(outcome.results);
  }, [grandPrix, onFinished, outcome]);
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
