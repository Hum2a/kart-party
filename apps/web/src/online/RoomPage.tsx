import { usePreloadRaceChunk } from "../kart/preload-race";
import { useCallback, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  kartTrackName,
  roomCodeSchema,
  type RoomPlayer,
  type LobbyDriver,
} from "@kart-party/game";
import { Button, LinkButton } from "../ui/primitives";
import { RaceView, type RaceActions } from "../race/RaceView";
import { preloadKartCanvas } from "../kart/KartDriverView";
import type { RaceStage } from "../kart/race-stage";
import { EmoteBar, EmoteFeed, PhraseBar, PhraseFeed } from "./emotes";
import { isMuted, readMutedNames, toggleMuted, writeMutedNames } from "./muted";
import { serverTime } from "../live/server-clock";
import { savedIdentity, savedName, type Identity } from "../live/identity";
import { useRoom } from "./use-room";
import { usePrefersReducedMotion } from "../anim/use-reduced-motion";
import { InviteGate, Notice } from "./room-gates";
import { Lobby, ReactionMute } from "./room-lobby";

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
