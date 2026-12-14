import { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { isMuted } from "./muted";
import {
  grandPrixCanCelebrate,
  kartCup,
  kartTrackName,
  type KartEmote,
  type KartPhrase,
  type LobbyDriver,
  type RoomPlayer,
  type RoomSettings,
  type RoomView,
} from "@kart-party/game";
import { Button, LinkButton, Segmented } from "../ui/primitives";
import { GrandPrixTable, Podium } from "../race/GrandPrixTable";
import { RaceOptions } from "../race/RaceOptions";
import {
  BodyPicker,
  CupPicker,
  DriverPicker,
  PaintPicker,
  TrackPicker,
} from "../race/pickers";
import { ResultsTable } from "../race/ResultsTable";
import { PodiumStage } from "../race/PodiumStage";
import { UnlockNotice } from "../unlocks/UnlockViews";
import { useGrandPrixUnlocks } from "../unlocks/unlocks";
import { podiumFromTable, podiumPlaces } from "../kart/podium";
import { AccessControls, InvitePanel, PlayerRow } from "./lobby-parts";
import { EmoteBar, PhraseBar } from "./emotes";
import { saveBody, saveDriver, savePaint } from "../live/identity";
import type { useRoom } from "./use-room";
import { useMusic } from "../audio/use-music";
import { playSfx } from "../audio/sfx";
import { SoundButton } from "../audio/SoundSettings";

type Request = ReturnType<typeof useRoom>["api"]["request"];

/** The lobby and results screens: roster, race setup, cup table and podium. */
export function Lobby({
  view,
  request,
  onEmote,
  onPhrase,
  mutedNames,
  onToggleMute,
  onReport,
  connected,
  prepareRace,
  muteReactions,
  onMuteReactions,
}: {
  view: RoomView;
  request: Request;
  onEmote: (emote: KartEmote) => void;
  onPhrase: (phrase: KartPhrase) => void;
  mutedNames: string[];
  onToggleMute: (player: RoomPlayer) => void;
  onReport: (player: RoomPlayer) => Promise<string>;
  connected: boolean;
  prepareRace: () => Promise<void>;
  muteReactions: boolean;
  onMuteReactions: (muted: boolean) => void;
}) {
  const host = view.hostId === view.selfId;
  const self = view.players.find((player) => player.playerId === view.selfId);
  const [notice, setNotice] = useState("");
  const [starting, setStarting] = useState(false);
  const [readying, setReadying] = useState(false);
  const [endingCup, setEndingCup] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // The room decides; this count only labels the start button.
  const waiting = view.players.filter(
    (p) => p.connected && p.playerId !== view.hostId && !p.ready,
  );
  const change = async (settings: RoomSettings) => {
    const ack = await request({ type: "settings", settings });
    setNotice(ack.ok ? "" : (ack.message ?? "Could not change the race."));
  };
  const settings = view.settings;
  // Stable while the karts are, so a ready tick does not rebuild the podium scene.
  const driverKey = view.players
    .map((p) => `${p.playerId}:${p.driver.style}:${p.driver.paint ?? ""}`)
    .join("|");
  const drivers = useMemo(
    () =>
      new Map<string, LobbyDriver>(
        view.players.map((player) => [player.playerId, player.driver]),
      ),
    [driverKey],
  );
  const gp = view.grandPrix;
  const gpFinished = Boolean(gp && gp.round >= gp.total);
  const cupLocked = Boolean(gp && !gpFinished);
  const myCupRow = gp?.table.find((row) => row.playerId === view.selfId);
  useMusic(view.phase === "results" && gpFinished ? "podium" : "menu");
  useEffect(() => {
    if (view.phase === "results" && gpFinished) playSfx("podium");
  }, [view.phase, gpFinished]);
  // The track the next Grand Prix race uses, while a cup is under way.
  const gpNextTrack =
    gp && !gpFinished && settings.mode === "grandPrix"
      ? kartCup(gp.cupId).tracks[gp.round]
      : undefined;
  // A finished Grand Prix may unlock paints and drivers on this device.
  const freshUnlocks = useGrandPrixUnlocks(
    view.phase === "results" && gp && gpFinished && grandPrixCanCelebrate(myCupRow)
      ? {
          key: `${view.code}:${gp.cupId}:${gp.table.map((row) => `${row.playerId}=${row.points}`).join(",")}`,
          cupId: gp.cupId,
          place: myCupRow?.place,
        }
      : null,
  );
  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 pb-16 pt-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-4 flex items-center gap-3">
            <LinkButton to="/" variant="secondary" className="min-h-10 px-3 text-base">
              ← Leave
            </LinkButton>
            <SoundButton />
          </div>
          <p className="text-sm font-bold uppercase tracking-wide text-muted">
            Room code
          </p>
          <h1 className="font-mono text-6xl font-black tracking-[0.2em] text-accent">
            {view.code}
          </h1>
        </div>
        <InvitePanel code={view.code} />
      </header>

      {view.phase === "results" && view.results ? (
        <section className="panel grid gap-4 p-5" aria-labelledby="results-heading">
          <h2 id="results-heading" className="wordmark text-3xl">
            {gpFinished ? "Grand Prix complete" : "Results"}
          </h2>
          <PodiumStage
            places={
              gpFinished && view.grandPrix
                ? podiumFromTable(view.grandPrix.table)
                : podiumPlaces(view.results)
            }
            drivers={drivers}
            fallback={
              gpFinished && view.grandPrix ? (
                <Podium table={view.grandPrix.table} selfId={view.selfId} />
              ) : null
            }
          />
          <UnlockNotice ids={freshUnlocks} />
          <ResultsTable results={view.results} selfId={view.selfId} />
          {view.grandPrix ? (
            <GrandPrixTable
              cupId={view.grandPrix.cupId}
              table={view.grandPrix.table}
              round={view.grandPrix.round}
              selfId={view.selfId}
            />
          ) : null}
        </section>
      ) : null}

      <section className="panel grid gap-3 p-5" aria-labelledby="players-heading">
        <h2 id="players-heading" className="wordmark text-2xl">
          Racers ({view.players.length}/8)
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          <AnimatePresence initial={false}>
            {view.players.map((player) => (
              <PlayerRow
                key={player.playerId}
                player={player}
                view={view}
                request={request}
                onNotice={setNotice}
                muted={isMuted(mutedNames, player.name)}
                onToggleMute={onToggleMute}
                onReport={(target) => {
                  void onReport(target).then(setNotice);
                }}
              />
            ))}
          </AnimatePresence>
        </ul>
        {self && !host ? (
          <Button
            variant={self.ready ? "secondary" : "primary"}
            className="justify-self-start px-8"
            aria-pressed={self.ready}
            disabled={readying || !connected}
            onClick={async () => {
              setReadying(true);
              if (!self.ready) await prepareRace();
              const ack = await request({
                type: "ready",
                ready: !self.ready,
                setupVersion: view.setupVersion,
              });
              setReadying(false);
              if (ack.ok) playSfx(self.ready ? "ui-tap" : "ui-confirm");
              else setNotice(ack.message ?? "Could not change that.");
            }}
          >
            {readying
              ? "Getting ready…"
              : self.ready
                ? "Ready ✓ (tap to cancel)"
                : "I’m ready"}
          </Button>
        ) : null}
        <EmoteBar onSend={onEmote} disabled={!connected} />
        <PhraseBar onSend={onPhrase} disabled={!connected} />
        <ReactionMute muted={muteReactions} onChange={onMuteReactions} />
        <AccessControls view={view} request={request} onNotice={setNotice} />
      </section>

      {self ? (
        <section className="panel p-5">
          <div className="grid gap-5">
            <DriverPicker
              value={self.driver.style}
              onChange={async (style) => {
                saveDriver(style);
                const ack = await request({
                  type: "driver",
                  style,
                  ...(self.driver.paint ? { paint: self.driver.paint } : {}),
                });
                if (!ack.ok) setNotice(ack.message ?? "Could not change driver.");
              }}
            />
            <PaintPicker
              value={self.driver.paint ?? "flame"}
              onChange={async (paint) => {
                savePaint(paint);
                const ack = await request({
                  type: "driver",
                  style: self.driver.style,
                  paint,
                });
                if (!ack.ok) setNotice(ack.message ?? "Could not change paint.");
              }}
            />
            <BodyPicker
              value={self.driver.body ?? "balanced"}
              onChange={async (body) => {
                saveBody(body);
                const ack = await request({
                  type: "driver",
                  style: self.driver.style,
                  ...(self.driver.paint ? { paint: self.driver.paint } : {}),
                  body,
                });
                if (!ack.ok) setNotice(ack.message ?? "Could not change kart body.");
              }}
            />
          </div>
        </section>
      ) : null}

      <section className="panel grid gap-5 p-5" aria-labelledby="race-heading">
        <h2 id="race-heading" className="wordmark text-2xl">
          Next race
        </h2>
        {gpNextTrack ? (
          <p className="text-lg font-bold">
            {kartCup(view.grandPrix!.cupId).name} · race {view.grandPrix!.round + 1} of{" "}
            {view.grandPrix!.total}: {kartTrackName(gpNextTrack)}
          </p>
        ) : null}
        {host ? (
          <>
            {cupLocked ? (
              <div className="grid justify-items-start gap-2">
                <p className="text-muted">
                  Cup rules stay fixed until the last race. Friends who join can score
                  from their first round.
                </p>
                {confirmEnd ? (
                  <div
                    className="flex flex-wrap gap-2"
                    role="group"
                    aria-label="End this cup?"
                  >
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setConfirmEnd(false)}
                    >
                      Keep cup
                    </Button>
                    <Button
                      type="button"
                      disabled={!connected || endingCup || starting}
                      onClick={async () => {
                        setEndingCup(true);
                        const ack = await request({ type: "end-cup" });
                        setEndingCup(false);
                        if (ack.ok) setConfirmEnd(false);
                        setNotice(
                          ack.ok
                            ? "Cup ended. You can change the setup."
                            : (ack.message ?? "Could not end the cup."),
                        );
                      }}
                    >
                      End cup
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={starting}
                    onClick={() => setConfirmEnd(true)}
                  >
                    End cup…
                  </Button>
                )}
              </div>
            ) : (
              <fieldset
                className="grid min-w-0 gap-5"
                disabled={starting || !connected}
              >
                <Segmented
                  label="Mode"
                  value={settings.mode}
                  onChange={(mode) => change({ ...settings, mode })}
                  options={[
                    { value: "race", label: "Single race" },
                    {
                      value: "grandPrix",
                      label: "Grand Prix",
                      note: "A cup of races, points",
                    },
                    {
                      value: "playlist",
                      label: "Playlist",
                      note: "Seeded track rotation",
                    },
                  ]}
                />
                {settings.mode === "playlist" ? (
                  <p className="text-muted">
                    Each race picks the next track from this room’s seeded rotation.
                    Just keep pressing start.
                  </p>
                ) : settings.mode === "grandPrix" ? (
                  <CupPicker
                    value={settings.cupId}
                    onChange={(cupId) => change({ ...settings, cupId })}
                  />
                ) : (
                  <TrackPicker
                    value={settings.trackId}
                    onChange={(trackId) => change({ ...settings, trackId })}
                  />
                )}
                <RaceOptions
                  value={settings}
                  onChange={(rules) => change({ ...settings, ...rules })}
                />
              </fieldset>
            )}
            {waiting.length ? (
              <p className="text-muted">
                Still getting ready: {waiting.map((player) => player.name).join(", ")}
              </p>
            ) : null}
            <Button
              className="justify-self-start px-10"
              disabled={starting || !connected || endingCup || waiting.length > 0}
              onClick={async () => {
                setStarting(true);
                await prepareRace();
                const ack = await request({
                  type: "start",
                  setupVersion: view.setupVersion,
                });
                setStarting(false);
                if (!ack.ok) setNotice(ack.message ?? "Could not start the race.");
              }}
            >
              {starting
                ? "Preparing race…"
                : waiting.length > 0
                  ? `Waiting for ${waiting.length} ${waiting.length === 1 ? "racer" : "racers"} to get ready`
                  : gpNextTrack && (view.grandPrix?.round ?? 0) > 0
                    ? `Next race: ${kartTrackName(gpNextTrack)}`
                    : settings.mode === "grandPrix"
                      ? gpFinished
                        ? "New Grand Prix"
                        : "Start Grand Prix"
                      : view.phase === "results"
                        ? "Race again"
                        : "Start race"}
            </Button>
          </>
        ) : (
          <p className="text-lg">
            {settings.mode === "grandPrix"
              ? `${kartCup(settings.cupId).name} Grand Prix`
              : kartTrackName(settings.trackId)}{" "}
            · {settings.laps} {settings.laps === 1 ? "lap" : "laps"} · {settings.cpu}{" "}
            CPU
            {settings.cpu > 0 ? ` (${settings.cpuLevel})` : ""} · items {settings.items}{" "}
            · {settings.speedClass}cc
            <span className="mt-2 block text-muted">
              {self?.ready
                ? "You’re ready. Waiting for the host to start…"
                : "Tap “I’m ready” when you are, then the host starts."}
            </span>
            {cupLocked ? (
              <span className="mt-2 block text-muted">
                New racers score from the first round they enter.
              </span>
            ) : null}
          </p>
        )}
        <p role="status" className="text-accent">
          {notice}
        </p>
      </section>
    </main>
  );
}

export function ReactionMute({
  muted,
  onChange,
}: {
  muted: boolean;
  onChange: (muted: boolean) => void;
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      aria-pressed={muted}
      onClick={() => onChange(!muted)}
    >
      Mute reactions
    </Button>
  );
}
