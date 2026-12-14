import {
  grandPrixTable,
  kartCup,
  maxRoomPlayers,
  type RoomView,
} from "@kart-party/game";
import { seatReservationMs, type Meta, type StoredPlayer } from "./room-types.ts";

/**
 * Roster layer: seat reservations, open-seat counting and the room view
 * each racer sees. Pure functions of the roster; the room class owns
 * mutating it.
 */
export function reservationEnd(player: StoredPlayer): number {
  return player.disconnectedAt === undefined
    ? 0
    : player.disconnectedAt + seatReservationMs;
}

export function availableSeats(
  players: Map<string, StoredPlayer>,
  connected: Set<string>,
  now: number,
): number {
  const occupied = [...players.values()].filter(
    (player) => connected.has(player.playerId) || reservationEnd(player) > now,
  ).length;
  return maxRoomPlayers - occupied;
}

export function buildRoomView(
  meta: Meta,
  players: Map<string, StoredPlayer>,
  connected: Set<string>,
  selfId: string,
): RoomView {
  return {
    code: meta.code,
    phase: meta.phase,
    settings: meta.settings,
    hostId: meta.hostId,
    selfId,
    locked: Boolean(meta.locked),
    listed: Boolean(meta.listed),
    setupVersion: meta.setupVersion ?? 0,
    players: [...players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => {
        const reservedUntil = reservationEnd(p);
        return {
          playerId: p.playerId,
          name: p.name,
          driver: {
            style: p.driver,
            ...(p.paint ? { paint: p.paint } : {}),
            ...(p.body ? { body: p.body } : {}),
          },
          connected: connected.has(p.playerId),
          ready: Boolean(p.ready),
          ...(reservedUntil > 0 ? { reservedUntil } : {}),
          wins: p.wins,
        };
      }),
    ...(meta.goAt !== undefined && meta.phase !== "lobby" ? { goAt: meta.goAt } : {}),
    ...(meta.raceId && meta.phase !== "lobby" ? { raceId: meta.raceId } : {}),
    ...(meta.results ? { results: meta.results } : {}),
    ...(meta.grandPrix
      ? {
          grandPrix: {
            cupId: meta.grandPrix.cupId,
            round: meta.grandPrix.races.length,
            total: kartCup(meta.grandPrix.cupId).tracks.length,
            table: grandPrixTable(meta.grandPrix.races),
          },
        }
      : {}),
  };
}
