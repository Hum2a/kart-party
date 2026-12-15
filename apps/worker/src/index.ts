import { Hono } from "hono";
import {
  errorReportSchema,
  leaderboardBoardKey,
  leaderboardBoardSchema,
  leaderboardReportSchema,
  leaderboardRulesVersion,
  leaderboardSubmissionSchema,
  roomCodeAlphabet,
  roomCodeSchema,
  validateLeaderboardGhost,
} from "@kart-party/game";
import { platformCapacityMessage } from "./capacity.ts";
import type { KartRoom } from "./room.ts";
import { applySecurityHeaders } from "./security-headers.ts";
import rootPackage from "../../../package.json" with { type: "json" };

export { KartRoom } from "./room.ts";
export { RoomDirectory } from "./directory.ts";

type Bindings = Env;
const app = new Hono<{ Bindings: Bindings }>();

app.use("*", async (c, next) => {
  await next();
  // A WebSocket upgrade response cannot be rebuilt without dropping the
  // socket. The document that opened it already carries the policy.
  // Durable Object responses also freeze their headers, so copy them.
  if (c.res.status === 101 || c.res.webSocket) return;
  const headers = new Headers(c.res.headers);
  applySecurityHeaders(headers);
  c.res = new Response(c.res.body, {
    status: c.res.status,
    statusText: c.res.statusText,
    headers,
  });
});

const rooms = (env: Env) => env.KART_ROOM as DurableObjectNamespace<KartRoom>;
const directory = (env: Env) =>
  env.ROOM_DIRECTORY.get(env.ROOM_DIRECTORY.idFromName("public"));

async function hashValue(purpose: string, value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`kart-party-${purpose}:${value}`),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
const hashAddress = (address: string) => hashValue("room-creation", address);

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
  // Loopback is the same case: the local dev server stamps 127.0.0.1, and a
  // load test on this machine has to open many rooms. Public clients are not
  // loopback.
  const address = c.req.header("CF-Connecting-IP");
  const loopback = address === "127.0.0.1" || address === "::1";
  if (address && !loopback) {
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

/**
 * Global time-trial leaderboards (#56). Public boards show display names
 * only; identity is a device-bound ID (#122) that is hashed before storage.
 * A submission's ghost is replayed for plausibility, then discarded.
 */
app.get("/api/leaderboard", async (c) => {
  const board = leaderboardBoardSchema.safeParse({
    trackId: c.req.query("trackId"),
    laps: Number(c.req.query("laps")),
    speedClass: c.req.query("speedClass"),
    rulesVersion: leaderboardRulesVersion,
  });
  if (!board.success)
    return c.json({ error: "bad-request", message: "Unknown leaderboard." }, 400);
  const entries = await directory(c.env).leaderboard(board.data);
  return c.json({ board: board.data, entries }, 200, {
    "Cache-Control": "public, max-age=30",
  });
});

app.post("/api/leaderboard", async (c) => {
  if (!originAllowed(c.req.url, c.req.header("Origin") ?? null))
    return c.json({ error: "forbidden", message: "Origin not allowed." }, 403);
  const length = Number(c.req.header("Content-Length") ?? 0);
  if (length > 512 * 1024)
    return c.json({ error: "bad-request", message: "That run is too large." }, 413);
  const parsed = leaderboardSubmissionSchema.safeParse(
    await c.req.json().catch(() => null),
  );
  if (!parsed.success)
    return c.json(
      {
        error: "bad-request",
        message: parsed.error.issues[0]?.message ?? "That run could not be read.",
      },
      400,
    );
  const { deviceId, name, ghost } = parsed.data;
  const check = validateLeaderboardGhost(ghost);
  if (!check.ok) return c.json({ error: "unverified", message: check.message }, 422);
  const board = {
    trackId: ghost.trackId,
    laps: ghost.laps,
    speedClass: ghost.speedClass,
    rulesVersion: leaderboardRulesVersion,
  } as const;
  const now = Date.now();
  const result = await directory(c.env).submitLeaderboard(
    board,
    {
      id: (
        await hashValue(
          "leaderboard-entry",
          `${leaderboardBoardKey(board)}:${deviceId}`,
        )
      ).slice(0, 24),
      name,
      timeMs: ghost.timeMs,
      lapsMs: ghost.lapsMs,
      submittedAt: now,
    },
    await hashValue("leaderboard-device", deviceId),
    now,
  );
  if (!result.ok && result.reason === "rate-limited")
    return c.json(
      {
        error: "rate-limited",
        message: "Lots of submissions just now. Please wait a little and try again.",
      },
      429,
      { "Retry-After": String(result.retryAfter ?? 60) },
    );
  if (!result.ok)
    return c.json(
      {
        error: "busy",
        message:
          "The leaderboard is full just now. Your time is still saved on this device.",
      },
      503,
    );
  return c.json({ board, entries: result.entries, placed: result.placed }, 201, {
    "Cache-Control": "no-store",
  });
});

app.post("/api/leaderboard/report", async (c) => {
  if (!originAllowed(c.req.url, c.req.header("Origin") ?? null))
    return c.json({ error: "forbidden", message: "Origin not allowed." }, 403);
  const parsed = leaderboardReportSchema.safeParse(
    await c.req.json().catch(() => null),
  );
  if (!parsed.success)
    return c.json(
      { error: "bad-request", message: "That report could not be read." },
      400,
    );
  const { deviceId, board, entryId } = parsed.data;
  const result = await directory(c.env).reportLeaderboard(
    board,
    entryId,
    await hashValue("leaderboard-device", deviceId),
    Date.now(),
  );
  if (!result.ok && result.reason === "rate-limited")
    return c.json(
      { error: "rate-limited", message: "Please wait a little and try again." },
      429,
      { "Retry-After": String(result.retryAfter ?? 60) },
    );
  if (!result.ok)
    return c.json(
      { error: "not-found", message: "That entry is no longer there." },
      404,
    );
  return c.json({ board, entries: result.entries }, 200, {
    "Cache-Control": "no-store",
  });
});

/**
 * Anonymous client error counting (#117): version and error kind only,
 * aggregated in the directory object. Nothing personal is accepted — the
 * schema is strict — and the response says nothing back.
 */
app.post("/api/errors", async (c) => {
  if (!originAllowed(c.req.url, c.req.header("Origin") ?? null))
    return c.body(null, 403);
  const parsed = errorReportSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.body(null, 400);
  const address = c.req.header("CF-Connecting-IP");
  const bucket = address ? await hashValue("error-count", address) : "local";
  const counted = await directory(c.env).countClientError(
    parsed.data,
    bucket,
    Date.now(),
  );
  if (counted) console.log(JSON.stringify({ event: "client-error", ...parsed.data }));
  return c.body(null, 204);
});

app.all("/api/*", (c) => c.json({ error: "not-found" }, 404));

app.onError((error, c) => {
  const message = platformCapacityMessage(error);
  if (!message) {
    console.error(JSON.stringify({ event: "worker-error", name: error.name }));
    return c.json(
      { error: "unavailable", message: "Something went wrong. Please try again." },
      500,
    );
  }
  console.log(JSON.stringify({ event: "platform-capacity" }));
  return c.json({ error: "capacity", message }, 503);
});

export default app;
