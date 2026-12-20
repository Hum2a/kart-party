// Post-deploy smoke test for a running Kart Party Worker.
// Usage: node scripts/smoke.mjs https://kart.humza.website
// It checks the health endpoint, the HTML shell, robots.txt, the manifest,
// creates one room and joins it over WebSocket with a hello message. It never
// deletes or changes any room it did not create, and the room it creates is
// left to expire by the normal idle timeout (there is no room delete API).
import { fileURLToPath } from "node:url";

const allowedLocalHosts = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const productionHost = "kart.humza.website";
const timeoutMs = 10_000;

function fail(message) {
  const error = new Error(message);
  error.smoke = true;
  throw error;
}

function parseBase(raw) {
  if (!raw) {
    console.error("Usage: node scripts/smoke.mjs https://kart.humza.website");
    process.exit(1);
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    console.error(`Smoke test failed: not a valid URL: ${raw}`);
    process.exit(1);
  }
  if (url.username || url.password || url.search || url.hash) {
    console.error(
      "Smoke test failed: pass a plain base URL without credentials, query or fragment.",
    );
    process.exit(1);
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    console.error("Smoke test failed: pass the site root, not a path.");
    process.exit(1);
  }
  const local = allowedLocalHosts.has(url.hostname);
  if (local) {
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      console.error("Smoke test failed: local smoke tests need http or https.");
      process.exit(1);
    }
  } else if (url.hostname !== productionHost) {
    console.error(
      `Smoke test failed: refusing ${url.hostname}. This script only runs against ${productionHost} or localhost.`,
    );
    process.exit(1);
  } else if (url.protocol !== "https:") {
    console.error("Smoke test failed: the production site must use https.");
    process.exit(1);
  }
  return url.origin;
}

function contentError(response, what) {
  return `${what} returned ${response.status} ${response.statusText}`;
}

async function getText(origin, path, what) {
  let response;
  try {
    response = await fetch(new URL(path, origin), {
      headers: { accept: "*/*", "user-agent": "kart-party-smoke/1.0" },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    fail(`${what} could not be reached: ${error.message}`);
  }
  if (!response.ok) fail(contentError(response, what));
  return { response, text: await response.text() };
}

function mediaType(response) {
  return (response.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
}

async function checkHealth(origin) {
  const { response, text } = await getText(origin, "/api/health", "health");
  if (mediaType(response) !== "application/json") {
    fail(`health returned content type ${mediaType(response) || "none"}`);
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    fail("health did not return JSON");
  }
  if (body?.ok !== true) fail("health did not report ok: true");
  const details = [body.env, body.version, body.commit]
    .filter((part) => typeof part === "string" && part.length > 0)
    .join(" ");
  console.log(`ok - health${details ? ` (${details})` : ""}`);
}

async function checkShell(origin) {
  const { response, text } = await getText(origin, "/", "HTML shell");
  if (mediaType(response) !== "text/html") {
    fail(`HTML shell returned content type ${mediaType(response) || "none"}`);
  }
  if (!/<!doctype html>/i.test(text) || !/<div[^>]+id=["']root["'][^>]*>/i.test(text)) {
    fail("HTML shell is missing the root element");
  }
  if (!/Kart Party/i.test(text)) fail("HTML shell does not name Kart Party");
  if (!/rel=["']manifest["']/i.test(text)) {
    fail("HTML shell does not link the manifest");
  }
  console.log("ok - HTML shell");
}

async function checkRobots(origin) {
  const { response, text } = await getText(origin, "/robots.txt", "robots.txt");
  if (!mediaType(response).startsWith("text/plain")) {
    fail(`robots.txt content type is ${mediaType(response) || "none"}`);
  }
  if (/<!doctype html/i.test(text)) fail("robots.txt is the app shell");
  if (!/User-agent:/i.test(text)) fail("robots.txt has no User-agent line");
  console.log("ok - robots.txt");
}

async function checkManifest(origin) {
  const { response, text } = await getText(origin, "/manifest.webmanifest", "manifest");
  const type = mediaType(response);
  if (type !== "application/manifest+json" && type !== "application/json") {
    fail(`manifest content type is ${type || "none"}`);
  }
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    fail("manifest is not valid JSON");
  }
  if (typeof manifest?.name !== "string" || manifest.name.length === 0) {
    fail("manifest has no name");
  }
  if (
    typeof manifest.start_url !== "string" &&
    typeof manifest.start_url !== "object"
  ) {
    fail("manifest has no start_url");
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
    fail("manifest has no icons");
  }
  console.log("ok - manifest");
}

async function checkRoomAndSocket(origin) {
  let response;
  try {
    response = await fetch(new URL("/api/rooms", origin), {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "user-agent": "kart-party-smoke/1.0",
      },
      body: "{}",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    fail(`creating a room failed: ${error.message}`);
  }
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  if (response.status !== 201) {
    fail(`creating a room returned ${response.status}: ${text.slice(0, 120)}`);
  }
  if (typeof body?.code !== "string" || !/^[A-HJ-NP-Z]{4}$/.test(body.code)) {
    fail(`creating a room returned an unexpected code: ${text.slice(0, 120)}`);
  }
  const code = body.code;
  console.log(`ok - room created (${code})`);

  const socketUrl = new URL(`/api/rooms/${code}/ws`, origin);
  socketUrl.protocol = origin.startsWith("https:") ? "wss:" : "ws:";
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl);
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // already closed
      }
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(
      () => finish(new Error("WebSocket hello timed out")),
      timeoutMs,
    );
    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({ type: "hello", name: "Smoke Check" }));
    });
    socket.addEventListener("message", (event) => {
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        finish(new Error("room sent a message that was not JSON"));
        return;
      }
      if (message?.type === "error") {
        finish(
          new Error(
            `room refused hello: ${message.code ?? "error"} ${message.message ?? ""}`.trim(),
          ),
        );
        return;
      }
      if (message?.type === "welcome") {
        if (typeof message.playerId !== "string" || typeof message.token !== "string") {
          finish(new Error("welcome message is missing playerId or token"));
          return;
        }
        console.log("ok - WebSocket hello accepted");
        finish();
      }
    });
    socket.addEventListener("error", () => {
      finish(new Error(`WebSocket to room ${code} failed to connect`));
    });
    socket.addEventListener("close", (event) => {
      if (!settled) {
        finish(
          new Error(
            `WebSocket closed before welcome (${event.code}${event.reason ? `: ${event.reason}` : ""})`,
          ),
        );
      }
    });
  });
}

async function main() {
  const origin = parseBase(process.argv[2]);
  console.log(`Smoke testing ${origin}`);
  await checkHealth(origin);
  await checkShell(origin);
  await checkRobots(origin);
  await checkManifest(origin);
  await checkRoomAndSocket(origin);
  console.log("Smoke test passed.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(
      `Smoke test failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
}

export { parseBase };
