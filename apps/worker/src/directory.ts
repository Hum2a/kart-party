import { DurableObject } from "cloudflare:workers";
import {
  leaderboardBoardKey,
  leaderboardBoardSchema,
  leaderboardReportHideThreshold,
  leaderboardSize,
  maxPublicRooms,
  publicRoomSchema,
  publicRoomTtlMs,
  roomCodeSchema,
  type LeaderboardBoard,
  type ErrorReport,
  type LeaderboardEntry,
  type PublicRoom,
} from "@kart-party/game";

type DirectoryEntry = PublicRoom & { refreshedAt?: number };

/** Room creations allowed per client address in one window (#6). */
export const roomCreationLimit = 12;
export const roomCreationWindowMs = 10 * 60 * 1000;
type CreationBucket = { windowStart: number; count: number };

/** Leaderboard submissions/reports allowed per device in one window (#56). */
export const leaderboardActionLimit = 30;
export const leaderboardActionWindowMs = 60 * 60 * 1000;
/** Stored per board; the public board shows leaderboardSize of them. */
const leaderboardStoredSize = 25;

type StoredLeaderboardEntry = LeaderboardEntry & {
  /** Hash of the device-bound ID; the raw ID is never stored or shown. */
  deviceHash: string;
  /** Hashes of devices that reported this entry. */
  reports: string[];
};

/**
 * The public quick-play list. A lease refresh keeps an unchanged room visible
 * without moving it ahead of a room whose public details actually changed.
 */
export class RoomDirectory extends DurableObject<Env> {
  private rooms(): Map<string, DirectoryEntry> {
    const saved = this.ctx.storage.kv.get<DirectoryEntry[]>("rooms") ?? [];
    return new Map(saved.map((room) => [room.code, room]));
  }

  private isFresh(room: DirectoryEntry, now: number) {
    return now - (room.refreshedAt ?? room.updatedAt) < publicRoomTtlMs;
  }

  private save(rooms: Map<string, DirectoryEntry>, now: number) {
    const fresh = [...rooms.values()]
      .filter((room) => this.isFresh(room, now))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      // Keep a little headroom beyond what the list shows.
      .slice(0, maxPublicRooms * 2);
    this.ctx.storage.kv.put("rooms", fresh);
  }

  /** A listed, joinable room's latest summary. */
  async upsert(raw: PublicRoom): Promise<void> {
    const room = publicRoomSchema.parse(raw);
    const rooms = this.rooms();
    const previous = rooms.get(room.code);
    const same =
      previous &&
      previous.phase === room.phase &&
      previous.mode === room.mode &&
      previous.players === room.players &&
      previous.openSeats === room.openSeats &&
      previous.trackId === room.trackId &&
      previous.cupId === room.cupId;
    rooms.set(room.code, {
      ...room,
      updatedAt: same ? previous.updatedAt : room.updatedAt,
      refreshedAt: room.updatedAt,
    });
    this.save(rooms, room.updatedAt);
  }

  async remove(code: string, now: number): Promise<void> {
    const rooms = this.rooms();
    if (!rooms.delete(roomCodeSchema.parse(code))) return;
    this.save(rooms, now);
  }

  /** Rooms with space, newest first. Lobbies come before rooms mid-race. */
  /**
   * Count one room creation against a hashed client address. The raw address
   * is never stored. Returns the seconds to wait when the limit is reached,
   * or 0 when this creation may go ahead.
   */
  async claimRoomCreation(addressHash: string, now: number): Promise<number> {
    const buckets =
      this.ctx.storage.kv.get<Record<string, CreationBucket>>("creationBuckets") ?? {};
    for (const [key, bucket] of Object.entries(buckets))
      if (now - bucket.windowStart >= roomCreationWindowMs) delete buckets[key];
    const bucket = buckets[addressHash] ?? { windowStart: now, count: 0 };
    if (bucket.count >= roomCreationLimit) {
      this.ctx.storage.kv.put("creationBuckets", buckets);
      return Math.max(
        1,
        Math.ceil((bucket.windowStart + roomCreationWindowMs - now) / 1000),
      );
    }
    bucket.count += 1;
    buckets[addressHash] = bucket;
    // Bound storage even under a flood of distinct addresses.
    const entries = Object.entries(buckets)
      .sort((a, b) => b[1].windowStart - a[1].windowStart)
      .slice(0, 500);
    this.ctx.storage.kv.put("creationBuckets", Object.fromEntries(entries));
    return 0;
  }

  // ---- leaderboards (#56) ------------------------------------------------
  // Boards live here rather than in a new binding: this object is already
  // the singleton directory, and free-tier storage is plenty for top-10
  // boards. Only scores are kept — submitted ghosts are validated by the
  // Worker and discarded.

  private boardEntries(board: LeaderboardBoard): StoredLeaderboardEntry[] {
    return (
      this.ctx.storage.kv.get<StoredLeaderboardEntry[]>(
        `leaderboard:${leaderboardBoardKey(board)}`,
      ) ?? []
    );
  }

  private publicEntries(board: LeaderboardBoard): LeaderboardEntry[] {
    return this.boardEntries(board)
      .filter((entry) => entry.reports.length < leaderboardReportHideThreshold)
      .slice(0, leaderboardSize)
      .map(({ deviceHash: _deviceHash, reports: _reports, ...entry }) => entry);
  }

  async leaderboard(board: LeaderboardBoard): Promise<LeaderboardEntry[]> {
    return this.publicEntries(leaderboardBoardSchema.parse(board));
  }

  /** Count one leaderboard action against a device hash; seconds to wait, or 0. */
  private claimLeaderboardAction(deviceHash: string, now: number): number {
    const buckets =
      this.ctx.storage.kv.get<Record<string, CreationBucket>>("leaderboardBuckets") ??
      {};
    for (const [key, bucket] of Object.entries(buckets))
      if (now - bucket.windowStart >= leaderboardActionWindowMs) delete buckets[key];
    const bucket = buckets[deviceHash] ?? { windowStart: now, count: 0 };
    if (bucket.count >= leaderboardActionLimit) {
      this.ctx.storage.kv.put("leaderboardBuckets", buckets);
      return Math.max(
        1,
        Math.ceil((bucket.windowStart + leaderboardActionWindowMs - now) / 1000),
      );
    }
    bucket.count += 1;
    buckets[deviceHash] = bucket;
    const entries = Object.entries(buckets)
      .sort((a, b) => b[1].windowStart - a[1].windowStart)
      .slice(0, 500);
    this.ctx.storage.kv.put("leaderboardBuckets", Object.fromEntries(entries));
    return 0;
  }

  /**
   * Record a validated score. One entry per device per board: a slower
   * resubmission keeps the best time and only refreshes the display name.
   */
  async submitLeaderboard(
    board: LeaderboardBoard,
    entry: LeaderboardEntry,
    deviceHash: string,
    now: number,
  ): Promise<
    | { ok: true; entries: LeaderboardEntry[]; placed: boolean }
    | { ok: false; reason: "rate-limited" | "quota"; retryAfter?: number }
  > {
    const parsedBoard = leaderboardBoardSchema.parse(board);
    const retryAfter = this.claimLeaderboardAction(deviceHash, now);
    if (retryAfter > 0) return { ok: false, reason: "rate-limited", retryAfter };
    const entries = this.boardEntries(parsedBoard);
    const existing = entries.find((candidate) => candidate.deviceHash === deviceHash);
    if (existing && existing.timeMs <= entry.timeMs) {
      existing.name = entry.name;
    } else if (existing) {
      Object.assign(existing, entry, { reports: existing.reports });
    } else {
      entries.push({ ...entry, deviceHash, reports: [] });
    }
    entries.sort((a, b) => a.timeMs - b.timeMs || a.submittedAt - b.submittedAt);
    try {
      this.ctx.storage.kv.put(
        `leaderboard:${leaderboardBoardKey(parsedBoard)}`,
        entries.slice(0, leaderboardStoredSize),
      );
    } catch {
      // Free-tier quota: the board keeps serving what it already has.
      return { ok: false, reason: "quota" };
    }
    const publicBoard = this.publicEntries(parsedBoard);
    return {
      ok: true,
      entries: publicBoard,
      placed: publicBoard.some((candidate) => candidate.id === entry.id),
    };
  }

  /**
   * Report an entry. Reports from enough distinct devices hide it from the
   * public board; the entry stays stored so a maintainer can review or
   * restore it, and the owner can still replace it with a new run.
   */
  async reportLeaderboard(
    board: LeaderboardBoard,
    entryId: string,
    deviceHash: string,
    now: number,
  ): Promise<
    | { ok: true; entries: LeaderboardEntry[] }
    | { ok: false; reason: "rate-limited" | "not-found"; retryAfter?: number }
  > {
    const parsedBoard = leaderboardBoardSchema.parse(board);
    const retryAfter = this.claimLeaderboardAction(deviceHash, now);
    if (retryAfter > 0) return { ok: false, reason: "rate-limited", retryAfter };
    const entries = this.boardEntries(parsedBoard);
    const entry = entries.find((candidate) => candidate.id === entryId);
    if (!entry) return { ok: false, reason: "not-found" };
    if (entry.deviceHash !== deviceHash && !entry.reports.includes(deviceHash)) {
      entry.reports = [...entry.reports, deviceHash].slice(0, 20);
      try {
        this.ctx.storage.kv.put(
          `leaderboard:${leaderboardBoardKey(parsedBoard)}`,
          entries,
        );
      } catch {
        // Quota: the report is dropped rather than failing the request.
      }
    }
    return { ok: true, entries: this.publicEntries(parsedBoard) };
  }

  /**
   * Anonymous client error counting (#117): aggregate counts by version and
   * error kind only. The bucket hash (of the client address) is used for
   * rate limiting and never stored alongside a count.
   */
  async countClientError(
    report: ErrorReport,
    bucketHash: string,
    now: number,
  ): Promise<boolean> {
    const buckets =
      this.ctx.storage.kv.get<Record<string, CreationBucket>>("errorBuckets") ?? {};
    for (const [key, bucket] of Object.entries(buckets))
      if (now - bucket.windowStart >= leaderboardActionWindowMs) delete buckets[key];
    const bucket = buckets[bucketHash] ?? { windowStart: now, count: 0 };
    if (bucket.count >= 60) return false;
    bucket.count += 1;
    buckets[bucketHash] = bucket;
    const counts =
      this.ctx.storage.kv.get<Record<string, { count: number; lastAt: number }>>(
        "errorCounts",
      ) ?? {};
    const key = `${report.version}:${report.kind}`;
    const entry = counts[key] ?? { count: 0, lastAt: now };
    entry.count += 1;
    entry.lastAt = now;
    counts[key] = entry;
    try {
      const keptBuckets = Object.entries(buckets)
        .sort((a, b) => b[1].windowStart - a[1].windowStart)
        .slice(0, 500);
      this.ctx.storage.kv.put("errorBuckets", Object.fromEntries(keptBuckets));
      const keptCounts = Object.entries(counts)
        .sort((a, b) => b[1].lastAt - a[1].lastAt)
        .slice(0, 100);
      this.ctx.storage.kv.put("errorCounts", Object.fromEntries(keptCounts));
    } catch {
      // Quota: drop the count rather than failing anyone's game.
      return false;
    }
    return true;
  }

  async list(now: number): Promise<PublicRoom[]> {
    const order = { lobby: 0, results: 1, countdown: 2, racing: 3 } as const;
    return [...this.rooms().values()]
      .filter((room) => this.isFresh(room, now))
      .sort((a, b) => order[a.phase] - order[b.phase] || b.updatedAt - a.updatedAt)
      .slice(0, maxPublicRooms)
      .map(({ refreshedAt: _refreshedAt, ...room }) => room);
  }
}
