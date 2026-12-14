import {
  maxRoomPlayers,
  publicRoomTtlMs,
  type DriverStyle,
  type GrandPrixState,
  type KartBody,
  type KartPaint,
  type RaceResult,
  type RateLimit,
  type RoomPhase,
  type RoomSettings,
} from "@kart-party/game";

/** Controls arrive about ten times a second per racer; allow bursts on reconnect. */
export const inputRateLimit: RateLimit = { capacity: 40, refillPerSecond: 25 };
/** A room with nobody connected is wiped after this long. */
export const idleRoomMs = 6 * 60 * 60 * 1000;
/** Save the running race this often; finishes, items and recoveries save at once. */
export const checkpointEveryTicks = 10;
export const listingRenewMs = publicRoomTtlMs / 3;
export const seatReservationMs = 45_000;
/** Sockets per room, including reconnects and not-yet-joined visitors (#6). */
export const maxRoomSockets = maxRoomPlayers * 3;

export function newRaceMetrics() {
  return {
    ticks: 0,
    worstAlarmLagMs: 0,
    frames: 0,
    frameBytes: 0,
    checkpoints: 0,
  };
}

export type Meta = {
  code: string;
  createdAt: number;
  lastActiveAt: number;
  phase: RoomPhase;
  settings: RoomSettings;
  hostId: string | null;
  goAt?: number;
  raceId?: string;
  raceCount: number;
  setupVersion?: number;
  results?: RaceResult[];
  /** The Grand Prix in progress or just finished, when the room is in that mode. */
  grandPrix?: GrandPrixState;
  /** Only racers already on the roster may come back in. Absent on older rooms. */
  locked?: boolean;
  /** Shown on the public quick-play list. */
  listed?: boolean;
};
export type StoredPlayer = {
  playerId: string;
  name: string;
  tokenHash: string;
  driver: DriverStyle;
  /** Absent on racers saved before kart paint existed. */
  paint?: KartPaint;
  body?: KartBody;
  wins: number;
  joinedAt: number;
  /** Ready for the next race; cleared when a race starts. */
  ready?: boolean;
  disconnectedAt?: number;
};
export type Attachment = { playerId?: string };

export const randomId = (bytes: number) => {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...data))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
