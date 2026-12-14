# Architecture Deep Dive

Kart Party is structured as a three-package **npm workspaces** monorepo built around a single invariant: **every race—solo practice or 8-player online—runs through [`RaceSession`](../packages/game/src/session.ts)**.

<div align="center">
  <img src="assets/architecture.svg" alt="Kart Party System Architecture" width="100%" />
</div>

---

## 1. Monorepo Boundaries

| Workspace                           | Name                 | Allowed Dependencies                                                                                | Forbidden Dependencies                                      |
| :---------------------------------- | :------------------- | :-------------------------------------------------------------------------------------------------- | :---------------------------------------------------------- |
| [`packages/game`](../packages/game) | `@kart-party/game`   | TypeScript, `zod`                                                                                   | DOM, React, Three.js, Cloudflare Workers APIs, `Date.now()` |
| [`apps/web`](../apps/web)           | `@kart-party/web`    | React 19, React Router 7, Tailwind CSS 4, Motion, Three.js (in `src/kart` only), `@kart-party/game` | Worker Durable Object internals                             |
| [`apps/worker`](../apps/worker)     | `@kart-party/worker` | Hono, Cloudflare Workers / Durable Objects, `@kart-party/game`                                      | DOM, React, Three.js                                        |

---

## 2. One Rulebook: Dual-Mode Execution

[`RaceSession`](../packages/game/src/session.ts) accepts injected simulation time (`elapsedMs` since **GO**) and produces plain JSON state (`KartRace`). That makes the exact same physics, track boundaries, items, CPU drivers, and recovery rules run identically in two places:

```mermaid
flowchart LR
    Game["packages/game: RaceSession (Pure TS + Zod)"]
    Practice["apps/web: Practice Mode (useLocalRace in browser)"]
    Online["apps/worker: KartRoom Durable Object (10 Hz alarm)"]
    Game --> Practice
    Game --> Online
```

### Practice Mode (`apps/web/src/practice/local-race.ts`)

- Instantiates `RaceSession.create(...)` directly in the browser.
- Supports `1–3` laps, `0–7` CPU racers, and off, classic or all items. Time Trial uses no CPUs or items.
- Supports local pause and resume. Record keys include the rules version, track, lap count and engine class. Time Trial and casual records have distinct keys. Versioned local cup saves restore completed rounds and the next course.

### Online Rooms (`apps/worker/src/room.ts`)

- Hosted inside a Cloudflare Durable Object (`KartRoom`) per 4-letter room code.
- Owns the room metadata (`meta`), roster (`players`), active `RaceSession` (`race`), and SQLite-backed KV storage (`this.ctx.storage.kv`).
- **Persists before acknowledging**: mutations (`hello`, `settings`, `driver`, `start`, `lobby`, `item`, `recover`) write to SQLite KV before sending `ack` or broadcasting room state.
- A single Durable Object alarm starts the race and drives the 10 Hz tick, public-list renewals, seat reservation checks and deletion after six idle hours. If a saved room is loaded with no alarm, it schedules one from the saved phase.

---

## 3. Room Lifecycle & Authoritative Tick

```mermaid
stateDiagram-v2
    [*] --> lobby: POST /api/rooms
    lobby --> countdown: Host sends "start" (3,000 ms)
    countdown --> racing: alarm() reaches goAt
    racing --> results: All humans finish / 30 s grace / lap cap
    results --> lobby: Host sends "lobby"
    results --> countdown: Host sends "start"
    lobby --> [*]: 6 h idle wipe
    results --> [*]: 6 h idle wipe
```

1. **Input Queueing**: Steering/pedal intents (`input` messages) arrive over WebSocket and are rate-limited (`capacity: 40, refillPerSecond: 25`) and stamped with `now - goAt`. Up to 4 pending inputs per racer are held in memory and folded into the next 100 ms `tick()`, which steps the underlying `20 ms` physics loop cleanly.
2. **Checkpointing.** Running race state is checkpointed every 10 ticks and whenever a driver finishes. Race creation, settlement and lobby return each group related state changes in a synchronous SQLite transaction. Settlement saves the result, accumulated wins and any cup points together.
3. **Race authority.** `RaceSession` computes lap gates, splits, finishes and shared item interactions from sequenced inputs. The browser predicts the driver's kart for immediate feedback and corrects it from room frames; it never reports a pose or a finish. Finishing in an open tab or reconnecting both use the room's saved driver status and results.
4. **Compatibility.** The legacy device-timed (`device-v1`) path is removed. A stored race still marked `device-v1` never resumes: the room returns to its lobby on load and old clients must reload. Rooms idle for six hours are wiped anyway, so this only catches a race saved moments before an update.
5. **Finish window.** The first human crossing opens a 30-second window, bounded by the race cap. The room projects its deadline to the browsers and records whether a DNF came from retirement, removal, disconnection or an expired window.

---

## 4. Client Rendering & Performance (`apps/web/src/kart`)

### Lazy-Loaded 3D Stage

[`apps/web/src/main.tsx`](../apps/web/src/main.tsx) lazy-loads `/practice`, `/school`, `/play`, `/r/:code` and `/settings`, and `three` is strictly confined to [`apps/web/src/kart`](../apps/web/src/kart). Visitors landing on `/` download zero Three.js code until they enter a race; the results podium loads its small scene only when results open.

Production builds emit `/sw.js` from [`build/offline-worker.ts`](../apps/web/build/offline-worker.ts). Each service worker serves its own cached app shell and assets together. A new build waits for the previous game's tabs to close before it takes control and removes older caches. The home screen shows when an update is ready. Room API requests and sockets still use the network, and an installed app can open practice and driving school offline.

### Frames, Not React State

Inside the race view, the `requestAnimationFrame` loop reads snapshots and local prediction state via React refs—never calling `setState` on every frame.

### Adaptive Graphics & Frame Health Probe

[`graphics.ts`](../apps/web/src/kart/graphics.ts) pairs a live frame-cadence monitor (`createFrameProbe`) with device capability checks (`safeGraphicsProfile`) and three tiers:

| Tier           |     Pixel Ratio Cap (Desktop / Mobile Budget)      | Spark Stride / Limit | Trail Limit | Nearby Karts Drawn |
| :------------- | :------------------------------------------------: | :------------------: | :---------: | :----------------: |
| **`high`**     | `1.5` (mobile `sharp` min `1.0`, `900k px` budget) |  Every `1` / `640`   |    `32`     |        `8`         |
| **`balanced`** |          `1.0` (mobile `200k px × 0.75`)           |  Every `2` / `320`   |     `0`     |        `4`         |
| **`low`**      |          `0.75` (mobile `200k px × 0.55`)          |  Every `4` / `128`   |     `0`     |        `2`         |

In **`auto`** mode:

- `> 20` players or `health === "strained"` (>20% slow frames `> 42 ms` over a 90-sample window) drops to `low`.
- `> 15` players uses `balanced`.
- GPUs with `maxTextureSize < 2048` automatically cap at `low`.

---

## 5. Synthesised Audio & Haptics

- **Web Audio (`race-audio.ts`)**: Generates a speed-reactive `sawtooth` engine oscillator (55–250 Hz through a 700 Hz lowpass filter) and `square`-wave musical cues (`go`, `launch`, `lap`, `final-lap`, `finish`, `place-up`, `slipstream`) with zero audio files. Audio stays off until explicitly enabled by a user tap.
- **Haptics (`device/haptics.ts`)**: Feature-detects `navigator.vibrate` for tactile phone controller feedback and safely no-ops on browsers without Vibration API support (such as iOS Safari).
