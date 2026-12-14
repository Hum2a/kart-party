import {
  grandPrixNextTrack,
  type KartTrackId,
  type PublicRoom,
} from "@kart-party/game";
import type { Meta, StoredPlayer } from "./room-types.ts";
import { availableSeats, reservationEnd } from "./room-roster.ts";

/**
 * Public-list layer: whether this room appears on the quick-play list and
 * what its summary says. Pure; the room class owns reporting changes to
 * the directory and scheduling renewals.
 */
export function listingSummary(
  meta: Meta,
  players: Map<string, StoredPlayer>,
  connected: Set<string>,
  raceTrackId: KartTrackId | undefined,
  now: number,
): PublicRoom | undefined {
  const openSeats = availableSeats(players, connected, now);
  const open = meta.listed && !meta.locked && connected.size > 0 && openSeats > 0;
  if (!open) return undefined;
  return {
    code: meta.code,
    players: connected.size,
    openSeats,
    phase: meta.phase,
    mode: meta.settings.mode,
    trackId:
      raceTrackId ??
      (meta.grandPrix ? grandPrixNextTrack(meta.grandPrix) : undefined) ??
      meta.settings.trackId,
    cupId: meta.settings.cupId,
    updatedAt: now,
  };
}

/** Change key for a summary: everything except when it was refreshed. */
export function listingKey(summary: PublicRoom | undefined): string {
  return summary ? JSON.stringify({ ...summary, updatedAt: 0 }) : "";
}

/** When the next seat reservation lapses, so the listing can be rechecked. */
export function nextReservationEnd(
  players: Map<string, StoredPlayer>,
  now: number,
): number {
  return Math.min(
    ...[...players.values()]
      .map((player) => reservationEnd(player))
      .filter((end) => end > now),
  );
}
