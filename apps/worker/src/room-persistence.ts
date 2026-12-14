import {
  RaceSession,
  defaultRoomSettings,
  roomSettingsSchema,
  type KartRace,
  type RoomSettings,
} from "@kart-party/game";
import type { Meta, StoredPlayer } from "./room-types.ts";

/**
 * Persistence layer: everything the room reads from and writes to its
 * SQLite-backed KV storage. The room class decides when; this module owns
 * the stored shapes and their upgrades.
 */
type Kv = DurableObjectStorage["kv"];

export type StoredRoom = {
  meta: Meta | undefined;
  players: Map<string, StoredPlayer>;
  session: RaceSession | undefined;
  /** A stored race exists but must not resume (legacy device-timed). */
  fencedRace: boolean;
  race: KartRace | undefined;
};

export function loadStoredRoom(kv: Kv): StoredRoom {
  const meta = kv.get<Meta>("meta");
  // Rooms saved before CPU levels and item modes keep working.
  if (meta) {
    const settings = meta.settings as Omit<Partial<RoomSettings>, "items"> & {
      items?: RoomSettings["items"] | boolean;
    };
    const upgraded = roomSettingsSchema.safeParse({
      ...defaultRoomSettings,
      ...settings,
      items:
        settings.items === true
          ? "all"
          : settings.items === false
            ? "off"
            : settings.items,
    });
    meta.settings = upgraded.success ? upgraded.data : { ...defaultRoomSettings };
  }
  const players = new Map(
    (kv.get<StoredPlayer[]>("players") ?? []).map((player) => [
      player.playerId,
      player,
    ]),
  );
  const stored = kv.get<KartRace & { timingMode?: string }>("race");
  // A race saved by an older build could be device-timed. That path is
  // removed, so such a race never resumes: the room returns to its lobby
  // and old clients must reload. Rooms idle for six hours are wiped
  // anyway, so this only catches a race saved moments before the update.
  const race = stored?.timingMode === "device-v1" ? undefined : stored;
  return {
    meta,
    players,
    session: race ? RaceSession.restore(race) : undefined,
    fencedRace: Boolean(stored && !race),
    race,
  };
}

export function saveMeta(kv: Kv, meta: Meta | undefined) {
  kv.put("meta", meta);
}

export function savePlayers(kv: Kv, players: Map<string, StoredPlayer>) {
  kv.put("players", [...players.values()]);
}

/** Returns true when a race was written (for checkpoint metrics). */
export function saveRace(kv: Kv, session: RaceSession | undefined): boolean {
  if (session) {
    kv.put("race", session.race);
    return true;
  }
  kv.delete("race");
  return false;
}
