import { DurableObject } from "cloudflare:workers";
import {
  maxPublicRooms,
  publicRoomSchema,
  publicRoomTtlMs,
  roomCodeSchema,
  type PublicRoom,
} from "@kart-party/game";

type DirectoryEntry = PublicRoom & { refreshedAt?: number };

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
  async list(now: number): Promise<PublicRoom[]> {
    const order = { lobby: 0, results: 1, countdown: 2, racing: 3 } as const;
    return [...this.rooms().values()]
      .filter((room) => this.isFresh(room, now))
      .sort((a, b) => order[a.phase] - order[b.phase] || b.updatedAt - a.updatedAt)
      .slice(0, maxPublicRooms)
      .map(({ refreshedAt: _refreshedAt, ...room }) => room);
  }
}
