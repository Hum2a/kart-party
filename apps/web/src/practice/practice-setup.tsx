import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import {
  dailyChallenge,
  grandPrixDone,
  grandPrixNextTrack,
  grandPrixTable,
  kartCup,
  kartTrackId,
  kartTrackName,
  nicknameSchema,
  type DriverStyle,
  type KartCupId,
  type KartBody,
  type KartPaint,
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
import { practicePlayerId, type PracticeSetup } from "./local-race";
import { formatRaceTime, readBest, readGhost, type PracticeMode } from "./records";
import {
  readLastPracticeSetup,
  readPracticePreferences,
  readSavedCup,
  writeLastPracticeSetup,
  writePracticePreferences,
  type SavedCup,
} from "./persistence";
import { Garage } from "./Garage";
import { LeaderboardPanel } from "./LeaderboardPanel";
import { boardFor } from "../api/leaderboard";
import { SoundButton } from "../audio/SoundSettings";
import { useMusic } from "../audio/use-music";
import { GrandPrixTable } from "../race/GrandPrixTable";

/** Choosing a practice race: quick/daily plans, saved cups and the setup form. */
export type PracticePlan = {
  mode: PracticeMode;
  cupId: KartCupId;
  showSplits?: boolean;
  /** Everything but the track, which a Grand Prix takes from its cup. */
  setup: PracticeSetup;
};

export const quickPlan = (): PracticePlan => ({
  mode: "race",
  cupId: "starter-cup",
  setup: {
    mode: "race",
    name: savedName() || "Racer",
    driver: savedDriver() ?? "racer",
    paint: savedPaint() ?? "flame",
    body: savedBody() ?? "balanced",
    trackId: kartTrackId,
    laps: 1,
    cpu: 3,
    cpuLevel: "easy",
    items: "off",
    speedClass: "50",
  },
});

export function lastPracticePlan(): PracticePlan | null {
  const saved = readLastPracticeSetup();
  if (!saved) return null;
  const timeTrial = saved.mode === "timeTrial";
  return {
    mode: saved.mode,
    cupId: saved.cupId,
    showSplits: saved.showSplits,
    setup: {
      name: savedName() || "Racer",
      driver: savedDriver() ?? "racer",
      paint: savedPaint() ?? "flame",
      body: savedBody() ?? "balanced",
      trackId: saved.trackId,
      ...saved.rules,
      ...(timeTrial ? { cpu: 0, cpuLevel: "normal", items: "off" } : {}),
      mode: saved.mode,
      showGhost: saved.showGhost,
    },
  };
}

export const dailyPlan = (date: string): PracticePlan => {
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

export function QuickPractice({
  onStart,
  daily,
}: {
  onStart: () => void;
  daily?: string;
}) {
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

export function SavedCupPanel({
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

export function PracticeSetupForm({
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
          writeLastPracticeSetup({
            mode,
            trackId,
            cupId,
            rules,
            showGhost,
            showSplits,
          });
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
