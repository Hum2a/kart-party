import { usePreloadRaceChunk } from "../kart/preload-race";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  kartCup,
  grandPrixCanCelebrate,
  kartTrackName,
  nicknameSchema,
  roomCodeSchema,
  type KartEmote,
  type KartPhrase,
  type RoomPlayer,
  type LobbyDriver,
  type RoomSettings,
  type RoomView,
} from "@kart-party/game";
import { Button, LinkButton, Segmented, TextField } from "../ui/primitives";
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
import { RaceView, type RaceActions } from "../race/RaceView";
import { PodiumStage } from "../race/PodiumStage";
import { UnlockNotice } from "../unlocks/UnlockViews";
import { useGrandPrixUnlocks } from "../unlocks/unlocks";
import { podiumFromTable, podiumPlaces } from "../kart/podium";
import { preloadKartCanvas } from "../kart/KartDriverView";
import type { RaceStage } from "../kart/race-stage";
import { AccessControls, InvitePanel, PlayerRow } from "./lobby-parts";
import { EmoteBar, EmoteFeed, PhraseBar, PhraseFeed } from "./emotes";
import { isMuted, readMutedNames, toggleMuted, writeMutedNames } from "./muted";
import { serverTime } from "../live/server-clock";
import {
  saveDriver,
  saveName,
  saveBody,
  savePaint,
  savedIdentity,
  savedName,
  type Identity,
} from "../live/identity";
import { useRoom } from "./use-room";
import { usePrefersReducedMotion } from "../anim/use-reduced-motion";
import { useMusic } from "../audio/use-music";
import { playSfx } from "../audio/sfx";
import { SoundButton } from "../audio/SoundSettings";
import { lookupRoom, type RoomLookup } from "../api/rooms";

export function RoomPage() {
  usePreloadRaceChunk();
  const params = useParams();
  const [search] = useSearchParams();
  const tvMode = search.get("tv") === "1";
  const code = roomCodeSchema.safeParse(params.code ?? "");
  const [identity, setIdentity] = useState<Identity | null>(() => {
    const name = savedName();
    return name ? savedIdentity(name) : null;
  });
  if (!code.success)
    return (
      <Notice title="That room link is not right">
        Room codes are four letters. Ask the host to share the link again.
      </Notice>
    );
  if (!identity)
    return <InviteGate key={code.data} code={code.data} onReady={setIdentity} />;
  return <Room code={code.data} identity={identity} tvMode={tvMode} />;
}

function InviteGate({
  code,
  onReady,
}: {
  code: string;
  onReady: (identity: Identity) => void;
}) {
  const [lookup, setLookup] = useState<RoomLookup>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    void lookupRoom(code).then((result) => {
      if (current) setLookup(result);
    });
    return () => {
      current = false;
    };
  }, [code, attempt]);

  if (lookup === "found") return <NameGate code={code} onReady={onReady} />;
  if (lookup === "missing")
    return <Notice title="This room has closed">Ask the host for a new invite.</Notice>;
  return (
    <main className="mx-auto grid max-w-xl gap-4 px-4 pt-16">
      <h1 className="wordmark text-4xl">
        {lookup === "unavailable"
          ? "Could not reach the room"
          : `Checking room ${code}…`}
      </h1>
      {lookup === "unavailable" && (
        <Button
          className="justify-self-start"
          onClick={() => {
            setLookup(undefined);
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </Button>
      )}
      <LinkButton to="/play" className="justify-self-start">
        Back
      </LinkButton>
    </main>
  );
}

function Notice({
  title,
  children,
  reload = false,
}: {
  title: string;
  children: React.ReactNode;
  reload?: boolean;
}) {
  return (
    <main className="mx-auto grid max-w-xl gap-4 px-4 pt-16">
      <h1 className="wordmark text-4xl">{title}</h1>
      <p className="text-muted">{children}</p>
      {reload && (
        <Button className="justify-self-start" onClick={() => location.reload()}>
          Reload game
        </Button>
      )}
      <LinkButton to="/play" className="justify-self-start">
        Back
      </LinkButton>
    </main>
  );
}

function NameGate({
  code,
  onReady,
}: {
  code: string;
  onReady: (identity: Identity) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  return (
    <main className="mx-auto grid max-w-xl gap-6 px-4 pt-12">
      <h1 className="wordmark text-4xl">
        Join room <span className="font-mono not-italic text-accent">{code}</span>
      </h1>
      <form
        className="panel grid gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = nicknameSchema.safeParse(name);
          if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Choose a name.");
            return;
          }
          saveName(parsed.data);
          onReady(savedIdentity(parsed.data));
        }}
      >
        <TextField
          label="Your name"
          value={name}
          maxLength={16}
          autoFocus
          autoComplete="nickname"
          onChange={(event) => {
            setName(event.target.value);
            setError("");
          }}
          error={error}
        />
        <Button type="submit">Join</Button>
      </form>
    </main>
  );
}

const stagePhase = { countdown: "grid", racing: "racing", results: "done" } as const;
const serverNow = serverTime;

function Room({
  code,
  identity,
  tvMode = false,
}: {
  code: string;
  identity: Identity;
  tvMode?: boolean;
}) {
  const room = useRoom(code, identity);
  const [initialMap, setInitialMap] = useState(false);
  const [muteReactions, setMuteReactions] = useState(false);
  const [mutedNames, setMutedNames] = useState<string[]>(() => readMutedNames());
  const toggleMute = useCallback((player: RoomPlayer) => {
    setMutedNames((current) => {
      const next = toggleMuted(current, player.name);
      writeMutedNames(next);
      return next;
    });
  }, []);
  const reportPlayer = useCallback(
    async (player: RoomPlayer): Promise<string> => {
      // Reporting also mutes them here, whatever the room answers (#120).
      setMutedNames((current) => {
        if (isMuted(current, player.name)) return current;
        const next = toggleMuted(current, player.name);
        writeMutedNames(next);
        return next;
      });
      const ack = await room.api.request({ type: "report", playerId: player.playerId });
      return ack.ok
        ? `Thanks — ${player.name} has been flagged and muted for you.`
        : (ack.message ?? "Could not send that report, but they are muted for you.");
    },
    [room.api],
  );
  const prepareRace = useCallback(async () => {
    setInitialMap(!(await preloadKartCanvas()));
  }, []);
  const view = room.room;
  const reduced = usePrefersReducedMotion();
  const drivers = useMemo(
    () =>
      new Map<string, LobbyDriver>(
        (view?.players ?? []).map((player) => [player.playerId, player.driver]),
      ),
    [view?.players],
  );
  const names = useMemo(
    () =>
      new Map<string, string>(
        (view?.players ?? []).map((player) => [player.playerId, player.name]),
      ),
    [view?.players],
  );
  const actions = useMemo<RaceActions>(
    () => ({
      input: (input) => room.api.sendInput(input),
      finish: (report) => room.api.request({ type: "finish", report }),
      item: (raceId) => room.api.request({ type: "item", raceId }),
      recover: (raceId) => room.api.request({ type: "recover", raceId }),
    }),
    [room.api],
  );
  const phase = view?.phase;
  const stage = useMemo<RaceStage | undefined>(
    () =>
      phase && phase !== "lobby"
        ? { phase: stagePhase[phase], goAt: view?.goAt, now: serverNow }
        : undefined,
    [phase, view?.goAt],
  );

  if (room.status === "full")
    return (
      <Notice title="This room is full">{room.message ?? "Try another room."}</Notice>
    );
  if (room.status === "closed")
    return <Notice title="This room has closed">Ask the host for a new invite.</Notice>;
  if (room.status === "incompatible")
    return (
      <Notice title="The game version changed" reload>
        {room.message}
      </Notice>
    );
  if (room.status === "kicked")
    return (
      <Notice title="You left the room">
        The host removed you from this room. You can create a room of your own.
      </Notice>
    );
  if (room.status === "locked")
    return (
      <Notice title="This room is locked">
        The host is not letting new racers in right now. Ask them to unlock it.
      </Notice>
    );
  if (room.status === "replaced")
    return (
      <Notice title="This seat moved to another tab">
        Continue racing in the tab that joined most recently.
      </Notice>
    );
  if (!view)
    return (
      <main className="grid min-h-dvh place-content-center justify-items-center gap-4 px-4">
        <p role="status" className="text-lg text-muted">
          {room.status === "reconnecting"
            ? "Reconnecting to the room…"
            : "Joining the room…"}
        </p>
        <LinkButton to="/play" variant="secondary">
          Back to play
        </LinkButton>
        {room.status === "reconnecting" ? (
          <Button variant="secondary" onClick={() => location.reload()}>
            Retry now
          </Button>
        ) : null}
      </main>
    );

  const connected = room.status === "open";
  const racing = view.phase === "countdown" || view.phase === "racing";
  // Racers at the wheel keep both hands on the controls; everyone else can react.
  const driving = Boolean(
    room.race?.participants.some(
      (p) => p.playerId === view.selfId && p.status === "RACING",
    ),
  );
  return (
    <>
      <ConnectionBanner status={room.status} />
      {muteReactions ? null : (
        <>
          <EmoteFeed
            emotes={room.emotes.filter(
              (item) =>
                item.playerId === view.selfId ||
                !isMuted(mutedNames, names.get(item.playerId)),
            )}
            names={names}
            selfId={view.selfId}
          />
          <PhraseFeed
            phrases={room.phrases.filter(
              (item) =>
                item.playerId === view.selfId ||
                !isMuted(mutedNames, names.get(item.playerId)),
            )}
            names={names}
            selfId={view.selfId}
          />
        </>
      )}
      <AnimatePresence mode="wait" initial={false}>
        {racing && stage ? (
          <motion.div
            key={`race-${view.raceId}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.12 : 0.25 }}
          >
            {tvMode && room.race ? (
              <section
                className="mx-auto grid max-w-6xl gap-2 px-4 pt-6"
                aria-label="TV leaderboard"
              >
                <h2 className="wordmark text-4xl">
                  {kartTrackName(room.race.trackId)}
                </h2>
                <ol className="grid gap-1 text-2xl font-bold sm:grid-cols-2">
                  {room.race.leaderboard.map((row) => (
                    <li key={row.playerId} className="panel px-4 py-2">
                      {row.place}. {row.name}
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
            <RaceView
              stage={stage}
              race={room.race}
              connected={connected}
              actions={actions}
              drivers={drivers}
              initialMap={initialMap}
              driveSettings={
                driving && view.phase === "racing" && view.raceId ? (
                  <RetireControl
                    raceId={view.raceId}
                    request={room.api.request}
                    connected={connected}
                  />
                ) : undefined
              }
              footer={<p className="text-muted">Waiting for everyone to finish…</p>}
            />
            {!driving ? (
              <div className="mx-auto max-w-4xl px-4 pb-10">
                <EmoteBar onSend={room.api.emote} disabled={!connected} />
                <PhraseBar onSend={room.api.phrase} disabled={!connected} />
                <ReactionMute muted={muteReactions} onChange={setMuteReactions} />
                <LinkButton to="/play" variant="secondary">
                  Leave room
                </LinkButton>
              </div>
            ) : null}
          </motion.div>
        ) : (
          <motion.div
            key="lobby"
            initial={{ opacity: 0, y: reduced ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.12 : 0.25 }}
          >
            <Lobby
              view={view}
              request={room.api.request}
              onEmote={room.api.emote}
              onPhrase={room.api.phrase}
              mutedNames={mutedNames}
              onToggleMute={toggleMute}
              onReport={reportPlayer}
              connected={connected}
              prepareRace={prepareRace}
              muteReactions={muteReactions}
              onMuteReactions={setMuteReactions}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function ConnectionBanner({ status }: { status: string }) {
  const reduced = usePrefersReducedMotion();
  return (
    <AnimatePresence>
      {status === "reconnecting" ? (
        <motion.p
          role="status"
          className="fixed inset-x-0 top-0 z-50 bg-highlight px-4 py-2 text-center font-bold text-highlight-foreground"
          initial={{ y: reduced ? 0 : -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: reduced ? 0 : -40, opacity: 0 }}
        >
          Connection lost — reconnecting…
        </motion.p>
      ) : null}
    </AnimatePresence>
  );
}

type Request = ReturnType<typeof useRoom>["api"]["request"];

function RetireControl({
  raceId,
  request,
  connected,
}: {
  raceId: string;
  request: Request;
  connected: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <div className="grid justify-items-start gap-2">
      {confirming ? (
        <>
          <p>You’ll receive a DNF and can watch the rest of the race.</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirming(false)}
            >
              Keep racing
            </Button>
            <Button
              type="button"
              disabled={!connected || busy}
              onClick={async () => {
                setBusy(true);
                const ack = await request({ type: "retire", raceId });
                setBusy(false);
                if (!ack.ok) setMessage(ack.message ?? "Could not retire.");
                else setConfirming(false);
              }}
            >
              {busy ? "Retiring…" : "Retire"}
            </Button>
          </div>
        </>
      ) : (
        <Button
          type="button"
          variant="secondary"
          disabled={!connected}
          onClick={() => setConfirming(true)}
        >
          Retire from this race…
        </Button>
      )}
      {message ? <p role="status">{message}</p> : null}
    </div>
  );
}

function ReactionMute({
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

function Lobby({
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
