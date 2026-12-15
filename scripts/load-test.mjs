// Local room load. Refuses every host except localhost. Never point it at
// production: each room it opens is a real room on that server.
import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const options = parseArgs(process.argv.slice(2));
const base = new URL(options.url);
if (
  (base.protocol !== "http:" && base.protocol !== "https:") ||
  !["localhost", "127.0.0.1", "::1"].includes(base.hostname)
) {
  console.error("The load test only runs against localhost or 127.0.0.1.");
  process.exit(1);
}

const roomCount = options.rooms;
const botCount = options.bots;
const raceSeconds = options.seconds;
if (roomCount < 1 || botCount < 1 || botCount > 8 || raceSeconds < 1) {
  console.error(
    "Usage: node scripts/load-test.mjs [--rooms 50] [--bots 8] [--seconds 8] [--spawn] [--url http://127.0.0.1:5180]",
  );
  process.exit(1);
}

const settings = {
  trackId: "party-ring-v1",
  laps: 1,
  cpu: 0,
  cpuLevel: "normal",
  items: "off",
  speedClass: "100",
  mode: "race",
  cupId: "starter-cup",
  mirror: false,
  weather: "dry",
  bumping: true,
  itemFrequency: "normal",
};

const started = performance.now();
let server;
try {
  if (options.spawn) server = await startDevServer(base);
  else await waitForHealth(base, 5_000);
  const before = memorySample(server?.pid);
  const rooms = [];
  for (let index = 0; index < roomCount; index += 5) {
    const batch = [];
    for (let offset = 0; offset < 5 && index + offset < roomCount; offset++)
      batch.push(runRoom(base, index + offset, botCount));
    rooms.push(...(await Promise.all(batch)));
  }
  await sleep(raceSeconds * 1000);
  const after = memorySample(server?.pid);
  const report = summarise(rooms, before, after, performance.now() - started);
  for (const room of rooms) for (const bot of room.bots) bot.socket.close();
  console.log(JSON.stringify(report, null, 2));
  if (report.connectionErrors > 0 || report.roomsStarted < roomCount)
    process.exitCode = 1;
} finally {
  if (server) stopDevServer(server);
}

function parseArgs(argv) {
  const options = {
    url: "http://127.0.0.1:5180",
    rooms: 50,
    bots: 8,
    seconds: 8,
    spawn: false,
  };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === "--spawn") options.spawn = true;
    else if (flag === "--url") options.url = value;
    else if (flag === "--rooms") options.rooms = Number(value);
    else if (flag === "--bots") options.bots = Number(value);
    else if (flag === "--seconds") options.seconds = Number(value);
    else {
      console.error(`Unknown argument ${flag}`);
      process.exit(1);
    }
    if (flag !== "--spawn") index += 1;
  }
  return options;
}

async function startDevServer(url) {
  const child = spawn(
    "npm",
    [
      "exec",
      "--workspace",
      "@kart-party/web",
      "--",
      "vite",
      "--host",
      "127.0.0.1",
      "--port",
      String(url.port || 5180),
      "--strictPort",
    ],
    { cwd: root, detached: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  let logs = "";
  const record = (chunk) => {
    logs = `${logs}${chunk}`.slice(-4_000);
  };
  child.stdout?.on("data", record);
  child.stderr?.on("data", record);
  child.unref();
  try {
    await waitForHealth(url, 60_000);
  } catch (error) {
    stopDevServer(child);
    const detail = error instanceof Error ? error.message : "dev server failed";
    throw new Error(`${detail}\n${logs}`);
  }
  return child;
}

function stopDevServer(child) {
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
}

async function waitForHealth(url, timeoutMs) {
  const health = new URL("/api/health", url);
  const deadline = performance.now() + timeoutMs;
  let last = "no response";
  while (performance.now() < deadline) {
    try {
      const response = await fetch(health);
      if (response.ok) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : "fetch failed";
    }
    await sleep(250);
  }
  throw new Error(`Local Worker did not become ready (${last}).`);
}

async function runRoom(url, index, bots) {
  const room = { index, code: null, error: null, bots: [], started: false };
  try {
    const created = await fetch(new URL("/api/rooms", url), { method: "POST" });
    const body = await created.json().catch(() => ({}));
    if (!created.ok || typeof body.code !== "string") {
      room.error = `create HTTP ${created.status}`;
      return room;
    }
    room.code = body.code;
    const host = await openBot(url, body.code, `Racer ${index + 1}a`);
    room.bots.push(host);
    host.send({
      type: "settings",
      requestId: `settings-${index}`,
      settings,
    });
    await host.next(
      (message) => message.type === "ack" && message.requestId === `settings-${index}`,
      5_000,
    );
    for (let bot = 1; bot < bots; bot++) {
      const name = `Racer ${index + 1}${String.fromCharCode(97 + bot)}`;
      const client = await openBot(url, body.code, name);
      room.bots.push(client);
      client.send({ type: "ready", requestId: `ready-${index}-${bot}`, ready: true });
    }
    await sleep(200);
    host.send({ type: "start", requestId: `start-${index}` });
    const ack = await host.next(
      (message) => message.type === "ack" && message.requestId === `start-${index}`,
      5_000,
    );
    room.started = ack.ok === true;
    if (!room.started) room.error = ack.message ?? "start refused";
  } catch (error) {
    room.error = error instanceof Error ? error.message : "room failed";
  }
  return room;
}

async function openBot(url, code, name) {
  const socketUrl = new URL(`/api/rooms/${code}/ws`, url);
  socketUrl.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  socketUrl.searchParams.set("version", "1");
  const socket = new WebSocket(socketUrl);
  const messages = [];
  const waiters = [];
  let failed = null;
  socket.addEventListener("message", (event) => {
    messages.push({ message: JSON.parse(String(event.data)), at: performance.now() });
    for (const wake of [...waiters]) wake();
  });
  socket.addEventListener("error", () => {
    failed = "socket error";
    for (const wake of waiters.splice(0)) wake();
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener(
      "error",
      () => reject(new Error(`Could not connect ${name}`)),
      {
        once: true,
      },
    );
  });
  const client = {
    socket,
    messages,
    send(value) {
      socket.send(JSON.stringify(value));
    },
    next(predicate, timeoutMs) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const recent = messages
            .slice(-6)
            .map((entry) => entry.message.type)
            .join(",");
          reject(new Error(`Timed out waiting in ${name}; last ${recent}`));
        }, timeoutMs);
        const look = () => {
          if (failed) {
            clearTimeout(timer);
            reject(new Error(failed));
            return;
          }
          const found = messages.find((entry) => predicate(entry.message));
          if (!found) return;
          const waiting = waiters.indexOf(look);
          if (waiting >= 0) waiters.splice(waiting, 1);
          clearTimeout(timer);
          resolve(found.message);
        };
        waiters.push(look);
        look();
      });
    },
  };
  client.send({ type: "hello", name });
  await client.next((message) => message.type === "welcome", 5_000);
  return client;
}

function summarise(rooms, before, after, elapsedMs) {
  const gaps = [];
  let connectionErrors = 0;
  let sockets = 0;
  for (const room of rooms) {
    if (room.error) connectionErrors += 1;
    for (const bot of room.bots) {
      sockets += 1;
      if (bot.socket.readyState !== WebSocket.OPEN) connectionErrors += 1;
      let previous;
      for (const entry of bot.messages) {
        if (typeof entry.message.serverNow !== "number") continue;
        if (previous) gaps.push(entry.at - previous);
        previous = entry.at;
      }
    }
  }
  gaps.sort((a, b) => a - b);
  return {
    host: "localhost",
    roomsRequested: rooms.length,
    roomsStarted: rooms.filter((room) => room.started).length,
    sockets,
    connectionErrors,
    elapsedMs: Math.round(elapsedMs),
    raceMessageGapsMs: gaps.length
      ? {
          samples: gaps.length,
          p50: percentile(gaps, 0.5),
          p95: percentile(gaps, 0.95),
        }
      : null,
    memory: { before, after },
    failures: rooms
      .filter((room) => room.error)
      .slice(0, 8)
      .map((room) => room.error),
  };
}

function percentile(sorted, ratio) {
  const index = Math.min(sorted.length - 1, Math.floor(ratio * (sorted.length - 1)));
  return Math.round(sorted[index]);
}

function memorySample(pid) {
  const usage = process.memoryUsage();
  return {
    loadTestRssKb: Math.round(usage.rss / 1024),
    serverRssKb: pid ? processTreeRss(pid) : null,
  };
}

function processTreeRss(pid) {
  const seen = new Set();
  const pending = [pid];
  let total = 0;
  while (pending.length > 0) {
    const current = pending.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    total += readRss(current);
    for (const child of childPids(current)) pending.push(child);
  }
  return total;
}

function readRss(pid) {
  try {
    const output = execFileSync("ps", ["-o", "rss=", "-p", String(pid)], {
      encoding: "utf8",
    });
    return Number(output.trim()) || 0;
  } catch {
    return 0;
  }
}

function childPids(pid) {
  try {
    const output = execFileSync("ps", ["-o", "pid=", "--ppid", String(pid)], {
      encoding: "utf8",
    });
    return output
      .split("\n")
      .map((line) => Number(line.trim()))
      .filter((value) => value > 0);
  } catch {
    return [];
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
