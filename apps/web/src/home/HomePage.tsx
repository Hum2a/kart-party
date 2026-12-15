import { useState } from "react";
import { Link } from "react-router";
import { motion } from "motion/react";
import {
  dailyChallenge,
  dailyStreak,
  kartTrackCatalogue,
  kartTrackName,
} from "@kart-party/game";
import { Button, LinkButton } from "../ui/primitives";
import { SoundButton } from "../audio/SoundSettings";
import { TrackPreview } from "../race/TrackPreview";
import { usePrefersReducedMotion } from "../anim/use-reduced-motion";
import { useMusic } from "../audio/use-music";
import { useSetting } from "../settings/settings";
import { appVersion, buildCommit } from "../version";
import { hasSeenRelease } from "../releases/release-seen";
import { useUpdateReady } from "../pwa/install";
import { StorageNotice } from "../ui/StorageNotice";
import { readLastSetupSummary } from "../practice/last-setup";
import gameplayPreviewUrl from "./media/gameplay.gif";
import gameplayStillUrl from "./media/screenshot-race.png";

export function HomePage() {
  useMusic("menu");
  const reduced = usePrefersReducedMotion();
  const [previewPaused, setPreviewPaused] = useState(false);
  const schoolDone = useSetting((value) => value.schoolDone);
  const updateReady = useUpdateReady();
  const unreadRelease = !hasSeenRelease(appVersion);
  const lastSetup = readLastSetupSummary();
  const today = new Date().toISOString().slice(0, 10);
  const daily = dailyChallenge(today);
  let dailyDone: string[] = [];
  try {
    dailyDone = JSON.parse(localStorage.getItem("kart-party:daily-done") ?? "[]");
  } catch {
    dailyDone = [];
  }
  const streak = dailyStreak(dailyDone, today);
  const showAnimatedPreview = !reduced && !previewPaused;
  return (
    <main className="mx-auto grid max-w-5xl gap-10 px-4 pb-16 pt-10 sm:pt-16">
      <StorageNotice />
      <div className="flex flex-wrap justify-end gap-2">
        <LinkButton
          to="/garage"
          variant="secondary"
          className="min-h-10 px-3 text-base"
        >
          Garage
        </LinkButton>
        <LinkButton
          to="/whats-new"
          variant="secondary"
          className="min-h-10 px-3 text-base"
        >
          What’s new
          {unreadRelease && (
            <span className="rounded bg-highlight px-1.5 py-0.5 text-xs text-highlight-foreground">
              New
            </span>
          )}
        </LinkButton>
        <LinkButton to="/help" variant="secondary" className="min-h-10 px-3 text-base">
          Help
        </LinkButton>
        <LinkButton
          to="/settings"
          variant="secondary"
          className="min-h-10 px-3 text-base"
        >
          Settings
        </LinkButton>
        <SoundButton />
      </div>
      <motion.header
        className="grid items-center gap-6 lg:grid-cols-[1.1fr_0.9fr]"
        initial={{ opacity: 0, y: reduced ? 0 : 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0.15 : 0.45, ease: [0.2, 0, 0, 1] }}
      >
        <div className="grid gap-5">
          <div className="chequer h-3 w-28 opacity-80" aria-hidden="true" />
          <h1 className="wordmark text-6xl leading-[0.9] sm:text-8xl">
            Kart <span className="text-accent">Party</span>
          </h1>
          <p className="max-w-xl text-lg text-muted sm:text-xl">
            Drift, boost and throw things at your friends. A free kart racer that runs
            in your browser, on your phone or your laptop.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <LinkButton to="/practice?quick=1&go=1" className="min-w-44">
              Quick race
            </LinkButton>
            {lastSetup ? (
              <LinkButton
                to="/practice?resume=1"
                variant="secondary"
                className="min-w-44"
              >
                Race last setup
              </LinkButton>
            ) : null}
          </div>
          <p className="text-sm text-muted">
            Quick race jumps straight into 1 lap of Party Ring at 50cc against easy
            rivals.
            {lastSetup ? ` Last setup: ${lastSetup}.` : ""}
          </p>
        </div>
        <figure className="panel grid gap-3 p-3">
          <img
            src={showAnimatedPreview ? gameplayPreviewUrl : gameplayStillUrl}
            alt="In-engine gameplay preview of a kart launching and cornering on Party Ring"
            className="aspect-video w-full rounded-xl border border-line object-cover"
            decoding="async"
          />
          <figcaption className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted">
            <span>Real-renderer preview · Party Ring</span>
            {reduced ? (
              <span>Still frame (reduced motion)</span>
            ) : (
              <Button
                variant="secondary"
                className="min-h-8 px-3 text-sm"
                onClick={() => setPreviewPaused((value) => !value)}
              >
                {previewPaused ? "Play preview" : "Pause preview"}
              </Button>
            )}
          </figcaption>
        </figure>
      </motion.header>

      <section aria-labelledby="start-heading" className="grid gap-4">
        <h2 id="start-heading" className="wordmark text-2xl">
          Three ways to start
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <article className="panel flex flex-col justify-between gap-4 p-5">
            <div className="grid gap-2">
              <h3 className="text-xl font-bold">Practice</h3>
              <p className="text-muted">
                Tune single races, Grand Prix cups, and ghost Time Trials — your last
                setup is remembered.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <LinkButton to="/practice" variant="secondary" className="w-full">
                Practise solo
              </LinkButton>
            </div>
          </article>
          <article className="panel flex flex-col justify-between gap-4 p-5">
            <div className="grid gap-2">
              <h3 className="text-xl font-bold">Play with friends</h3>
              <p className="text-muted">
                Open a four-letter room, share a QR invite, or join Quick Play with up
                to eight racers.
              </p>
            </div>
            <LinkButton to="/play" variant="secondary" className="w-full">
              Race friends
            </LinkButton>
          </article>
          <article className="panel flex flex-col justify-between gap-4 p-5">
            <div className="grid gap-2">
              <h3 className="text-xl font-bold">Driving school</h3>
              <p className="text-muted">
                Six short exercises for braking, charged drifts, rocket starts, items,
                and recovery.
              </p>
            </div>
            <LinkButton to="/school" variant="secondary" className="w-full">
              Driving school
            </LinkButton>
          </article>
        </div>
        {schoolDone ? null : (
          <section className="panel grid gap-2 p-4" aria-label="Getting started">
            <h3 className="font-bold">New here?</h3>
            <ol className="list-decimal pl-5 text-muted">
              <li>Hit Quick race above for an immediate one-lap warm-up.</li>
              <li>Try Driving school for braking, drifting and boosts.</li>
              <li>Open Play with friends to share a room code on phones or laptops.</li>
            </ol>
          </section>
        )}
      </section>
      <section className="panel grid gap-2 p-5" aria-labelledby="daily-heading">
        <h2 id="daily-heading" className="wordmark text-2xl">
          Daily challenge
        </h2>
        <p className="text-muted">
          {kartTrackName(daily.trackId)} · {daily.laps}{" "}
          {daily.laps === 1 ? "lap" : "laps"} · {daily.speedClass}cc · {daily.weather}
          {daily.mirror ? " · mirrored" : ""}
          {streak ? ` · ${streak}-day streak` : ""}
          {dailyDone.includes(today) ? " · done today ✓" : ""}
        </p>
        <div>
          <LinkButton
            to={`/practice?daily=${today}`}
            variant="secondary"
            className="min-w-44"
          >
            Race today’s challenge
          </LinkButton>
        </div>
      </section>

      {updateReady ? (
        <p role="status" className="panel p-4 text-muted">
          A Kart Party update is ready. Close all open game tabs and app windows, then
          reopen the game to install it.
        </p>
      ) : null}

      <section aria-labelledby="tracks-heading" className="grid gap-4">
        <h2 id="tracks-heading" className="wordmark text-2xl">
          {kartTrackCatalogue.length} tracks
        </h2>
        <ul className="grid gap-4 sm:grid-cols-3">
          {kartTrackCatalogue.map((track, i) => (
            <motion.li
              key={track.id}
              className="panel grid gap-2 p-4"
              initial={{ opacity: 0, y: reduced ? 0 : 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{
                delay: reduced ? 0 : 0.08 * i,
                duration: reduced ? 0.12 : 0.35,
              }}
            >
              <TrackPreview
                trackId={track.id}
                className="mx-auto aspect-square w-full max-w-44"
              />
              <h3 className="text-xl font-bold">{track.name}</h3>
              <p className="text-muted">{track.blurb}</p>
            </motion.li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="how-heading"
        className="panel grid gap-4 p-5 sm:grid-cols-3"
      >
        <h2 id="how-heading" className="wordmark text-2xl sm:col-span-3">
          How to drive
        </h2>
        <div>
          <h3 className="font-bold text-highlight">Keyboard</h3>
          <p className="text-muted">
            Arrows or WASD to drive. Space to drift. E for your item. R to get back on
            the track.
          </p>
        </div>
        <div>
          <h3 className="font-bold text-highlight">Phone</h3>
          <p className="text-muted">
            Slide the steering pad, hold Accelerate, and use Drift through the corners.
            Landscape works best.
          </p>
        </div>
        <div>
          <h3 className="font-bold text-highlight">Gamepad</h3>
          <p className="text-muted">
            Left stick steers, A accelerates, B brakes, RB or RT drifts, X uses your
            item and Y puts you back on the track.
          </p>
        </div>
        <p className="text-muted sm:col-span-3">
          Hold a drift to charge it, then let go for a boost. Accelerate right on GO for
          a rocket start.
        </p>
      </section>

      <footer className="text-sm text-muted">
        <p>
          Kart Party is an original game. The tracks, karts and drivers are all drawn in
          code.{" "}
          <a className="underline" href="https://github.com/Hum2a/kart-party">
            Source on GitHub
          </a>
          .{" "}
          <Link className="underline" to="/whats-new">
            Version {appVersion} ({buildCommit})
          </Link>
          .{" "}
          <Link className="underline" to="/privacy">
            Privacy
          </Link>
          .
        </p>
      </footer>
    </main>
  );
}
