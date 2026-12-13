import { Hono } from "hono";
import { roomCodeAlphabet, roomCodeSchema } from "@kart-party/game";
import type { KartRoom } from "./room.ts";
import rootPackage from "../../../package.json" with { type: "json" };

export { KartRoom } from "./room.ts";
export { RoomDirectory } from "./directory.ts";

type Bindings = Env;
const app = new Hono<{ Bindings: Bindings }>();

const rooms = (env: Env) => env.KART_ROOM as DurableObjectNamespace<KartRoom>;
const directory = (env: Env) =>
  env.ROOM_DIRECTORY.get(env.ROOM_DIRECTORY.idFromName("public"));

async function hashAddress(address: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`kart-party-room-creation:${address}`),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * A browser socket must come from this site (or a local dev server). Requests
 * with no Origin are non-browser clients and are left to the room's own
 * checks; a mismatched Origin is always refused.
 */
export function originAllowed(requestUrl: string, origin: string | null): boolean {
  if (!origin) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.host === new URL(requestUrl).host) return true;
  return ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (b) => roomCodeAlphabet[b % roomCodeAlphabet.length]).join(
    "",
  );
}

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    env: c.env.APP_ENV,
    version: rootPackage.version,
    // Injected by the deploy pipeline as a Worker var; "unknown" until then,
    // which itself tells a stale Worker from a stale cache.
    commit:
      (c.env as Env & { BUILD_COMMIT?: string }).BUILD_COMMIT?.slice(0, 7) ?? "unknown",
  }),
);

app.post("/api/rooms", async (c) => {
  // Cloudflare sets CF-Connecting-IP on every real request and overwrites any
  // client-supplied value. Without it (local tests) there is no address to
  // count against, so creation proceeds uncounted rather than sharing a bucket.
  const address = c.req.header("CF-Connecting-IP");
  if (address) {
    const retryAfter = await directory(c.env).claimRoomCreation(
      await hashAddress(address),
      Date.now(),
    );
    if (retryAfter > 0)
      return c.json(
        {
          error: "rate-limited",
          message:
            "Lots of rooms created just now. Please wait a little and try again.",
        },
        429,
        { "Retry-After": String(retryAfter) },
      );
  }
  const listed = c.req.query("listed") === "1";
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newCode();
    const stub = rooms(c.env).get(rooms(c.env).idFromName(code));
    if (await stub.create(code, Date.now(), listed)) return c.json({ code }, 201);
  }
  return c.json(
    { error: "busy", message: "Could not find a free room code. Try again." },
    503,
  );
});

/** Open public rooms for quick play. Room codes and counts only, never names. */
app.get("/api/rooms/public", async (c) => {
  const rooms = await directory(c.env).list(Date.now());
  return c.json({ rooms }, 200, { "Cache-Control": "no-store" });
});

app.get("/api/rooms/:code", async (c) => {
  const code = roomCodeSchema.safeParse(c.req.param("code"));
  if (!code.success) return c.json({ exists: false }, 404);
  const stub = rooms(c.env).get(rooms(c.env).idFromName(code.data));
  const room = await stub.describe();
  return c.json({ code: code.data, ...room }, room.exists ? 200 : 404, {
    "Cache-Control": "no-store",
  });
});

app.get("/api/rooms/:code/ws", async (c) => {
  const code = roomCodeSchema.safeParse(c.req.param("code"));
  if (!code.success) return c.text("Room not found", 404);
  if (c.req.header("Upgrade") !== "websocket")
    return c.text("Expected a WebSocket", 426);
  if (!originAllowed(c.req.url, c.req.header("Origin") ?? null))
    return c.text("Origin not allowed", 403);
  const stub = rooms(c.env).get(rooms(c.env).idFromName(code.data));
  return stub.fetch(c.req.raw);
});

app.all("/api/*", (c) => c.json({ error: "not-found" }, 404));

export default app;
