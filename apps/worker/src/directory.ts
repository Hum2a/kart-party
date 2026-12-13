import { DurableObject } from "cloudflare:workers";
import {
  maxPublicRooms,
  publicRoomSchema,
  publicRoomTtlMs,
  roomCodeSchema,
  type PublicRoom,
} from "@kart-party/game";

type DirectoryEntry = PublicRoom & { refreshedAt?: number };

/** Room creations allowed per client address in one window (#6). */
export const roomCreationLimit = 12;
export const roomCreationWindowMs = 10 * 60 * 1000;
type CreationBucket = { windowStart: number; count: number };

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

  async list(now: number): Promise<PublicRoom[]> {
    const order = { lobby: 0, results: 1, countdown: 2, racing: 3 } as const;
    return [...this.rooms().values()]
      .filter((room) => this.isFresh(room, now))
      .sort((a, b) => order[a.phase] - order[b.phase] || b.updatedAt - a.updatedAt)
      .slice(0, maxPublicRooms)
      .map(({ refreshedAt: _refreshedAt, ...room }) => room);
  }
}
