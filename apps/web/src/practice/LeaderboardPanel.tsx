import { useEffect, useState } from "react";
import {
  kartTrackName,
  nicknameSchema,
  type KartGhost,
  type LeaderboardBoard,
  type LeaderboardEntry,
} from "@kart-party/game";
import {
  fetchLeaderboard,
  reportLeaderboardEntry,
  submitLeaderboard,
} from "../api/leaderboard";
import { Button } from "../ui/primitives";
import { formatRaceTime } from "./records";

/**
 * The public time-trial board for the selected course (#56). Rankings show
 * display names only; submitting sends the saved best ghost for server
 * validation under this device's anonymous ID. Nothing is submitted until
 * the racer asks.
 */
export function LeaderboardPanel({
  board,
  name,
  ghost,
}: {
  board: LeaderboardBoard;
  name: string;
  ghost: KartGhost | undefined;
}) {
  const [entries, setEntries] = useState<LeaderboardEntry[] | undefined>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const boardKey = `${board.trackId}:${board.laps}:${board.speedClass}`;

  useEffect(() => {
    let live = true;
    setEntries(undefined);
    setNotice("");
    void fetchLeaderboard(board).then((result) => {
      if (!live) return;
      if (result.ok) setEntries(result.entries);
      else setNotice(result.message);
    });
    return () => {
      live = false;
    };
    // boardKey stands in for the board object, which is rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardKey]);

  const submit = async () => {
    if (!ghost) return;
    const parsed = nicknameSchema.safeParse(name);
    if (!parsed.success) {
      setNotice(parsed.error.issues[0]?.message ?? "Choose a name first.");
      return;
    }
    setBusy(true);
    const result = await submitLeaderboard(parsed.data, ghost);
    setBusy(false);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setEntries(result.entries);
    setNotice(
      result.placed
        ? "Your best run is on the board. Lovely driving."
        : "Run verified, but it did not reach the top 10 this time.",
    );
  };

  const report = async (entry: LeaderboardEntry) => {
    setBusy(true);
    const result = await reportLeaderboardEntry(board, entry.id);
    setBusy(false);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setEntries(result.entries);
    setNotice("Thanks — that entry has been flagged for review.");
  };

  return (
    <section className="panel grid gap-3 p-5" aria-labelledby="leaderboard-heading">
      <h2 id="leaderboard-heading" className="wordmark text-2xl">
        Leaderboard
      </h2>
      <p className="text-muted">
        Fastest verified time trials on {kartTrackName(board.trackId)}, {board.laps}{" "}
        {board.laps === 1 ? "lap" : "laps"}, {board.speedClass}cc. Display names only —
        no accounts.
      </p>
      {entries === undefined && !notice ? (
        <p role="status" className="text-muted">
          Loading the board…
        </p>
      ) : entries && entries.length > 0 ? (
        <ol className="grid gap-1">
          {entries.map((entry, index) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1"
            >
              <span className="w-6 font-bold tabular-nums">{index + 1}.</span>
              <span className="min-w-24 font-bold">{entry.name}</span>
              <span className="tabular-nums">{formatRaceTime(entry.timeMs)}</span>
              <button
                type="button"
                className="text-sm text-muted underline disabled:opacity-50"
                disabled={busy}
                aria-label={`Report ${entry.name}'s entry`}
                onClick={() => void report(entry)}
              >
                Report
              </button>
            </li>
          ))}
        </ol>
      ) : entries ? (
        <p className="text-muted">No times yet. Yours could be the first.</p>
      ) : null}
      {notice ? (
        <p role="status" className="text-muted">
          {notice}
        </p>
      ) : null}
      {ghost ? (
        <div>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            Submit my best run ({formatRaceTime(ghost.timeMs)})
          </Button>
          <p className="mt-2 text-sm text-muted">
            Your saved ghost is sent for checking, then discarded. Only your display
            name and time stay on the board.
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">
          Finish a time trial here and your best run can be submitted.
        </p>
      )}
    </section>
  );
}
