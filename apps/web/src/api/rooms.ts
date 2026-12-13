import {
  publicRoomListSchema,
  roomCodeSchema,
  type PublicRoom,
} from "@kart-party/game";

export async function createRoom(
  fetcher: typeof fetch = fetch,
  listed = false,
): Promise<{ ok: true; code: string } | { ok: false; message: string }> {
  try {
    const response = await fetcher(listed ? "/api/rooms?listed=1" : "/api/rooms", {
      method: "POST",
      signal: AbortSignal.timeout(8_000),
    });
    const body = (await response.json()) as { code?: unknown; message?: unknown };
    const code = roomCodeSchema.safeParse(body.code);
    if (response.ok && code.success) return { ok: true, code: code.data };
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("Retry-After"));
      const wait =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? ` Try again in about ${Math.max(1, Math.ceil(retryAfter / 60))} minute${retryAfter > 60 ? "s" : ""}.`
          : " Please wait a little and try again.";
      return {
        ok: false,
        message: `Lots of rooms have been created just now.${wait}`,
      };
    }
    return {
      ok: false,
      message:
        typeof body.message === "string" ? body.message : "Could not create a room.",
    };
  } catch {
    return { ok: false, message: "Could not reach the server. Check your connection." };
  }
}

export type RoomLookup = "found" | "missing" | "unavailable";

export async function lookupRoom(
  code: string,
  fetcher: typeof fetch = fetch,
): Promise<RoomLookup> {
  try {
    const response = await fetcher(`/api/rooms/${encodeURIComponent(code)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (response.status === 404) return "missing";
    return response.ok ? "found" : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Open public rooms, newest lobbies first. An empty list when offline. */
export async function listPublicRooms(
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; rooms: PublicRoom[] } | { ok: false }> {
  try {
    const response = await fetcher("/api/rooms/public");
    if (!response.ok) return { ok: false };
    const body = publicRoomListSchema.safeParse(await response.json());
    return body.success ? { ok: true, rooms: body.data.rooms } : { ok: false };
  } catch {
    return { ok: false };
  }
}
