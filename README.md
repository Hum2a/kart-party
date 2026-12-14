<div align="center">

<a href="https://kart.humza.website">
  <img src="docs/assets/banner.svg" alt="Kart Party — Drift, boost and throw items in your browser" width="100%" />
</a>

<br />

[![Play Live](https://img.shields.io/badge/Play%20Live-kart.humza.website-ff5a36?style=for-the-badge&logo=cloudflare&logoColor=white)](https://kart.humza.website)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-149eca?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-0.186-0f1226?style=for-the-badge&logo=threedotjs&logoColor=3ee0d0)](https://threejs.org/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Durable%20Objects-f38020?style=for-the-badge&logo=cloudflareworkers&logoColor=white)](https://developers.cloudflare.com/durable-objects/)
[![Version](https://img.shields.io/github/v/tag/Hum2a/kart-party?style=for-the-badge&label=version&color=111111)](https://github.com/Hum2a/kart-party/tags)
[![Licence: MIT](https://img.shields.io/badge/Licence-MIT-16a34a?style=for-the-badge)](LICENSE)

**An original, zero-asset browser kart racer.**
Drift, slipstream, glide off ramps, and throw items across eight original tracks — solo against CPU rivals or online with up to eight human racers on phones and laptops.

[Play Now](https://kart.humza.website) · [How to play](#how-to-play) · [Tracks](#tracks) · [Gameplay & Mechanics](#gameplay--mechanics) · [Getting Started](#getting-started) · [Docs](docs/architecture.md) · [Licence](#licence)

<img src="docs/assets/gameplay.gif" alt="Gameplay clip: a kart launches from the Party Ring grid and drives into the first bend" width="640" />

</div>

## How to play

1. **Pick a race.** Choose **Quick practice** for a one-lap race against easy rivals, **Practise solo** for a single race, Grand Prix cup or ghost time trial, or **Race friends** to open a room and share its four-letter code.
2. **Drive.** Accelerate with `W` or `↑` (the **A** pedal on touch), steer with `A`/`D` or `←`/`→`, brake or reverse with `S` or `↓`, and hold `Space` while steering to drift. Release the drift for a boost.
3. **Use items and recover.** Press `E` to use a held item and `R` to return to the track after a spin or a bad landing. On a phone, use the on-screen pedals and thumb pad or steering slider; a gamepad works too.
4. **Finish first.** Cross every checkpoint, mind the hazards and shortcuts, and beat the room-recorded clock. New to kart racers? Start with **Driving school** for braking, drifting and boosts.

<div align="center">
  <img src="docs/assets/screenshot-race.png" alt="Screenshot: chase view of a red kart racing round Party Ring" width="49%" />
  <img src="docs/assets/screenshot-home.png" alt="Screenshot: Kart Party home screen with Race friends, Quick practice, Practise solo and Driving school" width="49%" />
</div>

<div align="center">
  <img src="docs/assets/screenshot-practice.png" alt="Screenshot: practice setup with driver, kart paint and kart body choices" width="70%" />
</div>

_Screenshots and clip captured from the production build._

---

> [!TIP]
> **Zero downloaded assets.** Every track ribbon, kart chassis, driver helmet, particle spark, and Web Audio engine synth is generated in code. The home page stays light because the 3D stage (`three`) is lazy-loaded only when a race starts.

## Contents

- [How to play](#how-to-play)
- [Highlights](#highlights)
- [Tracks](#tracks)
- [Gameplay and mechanics](#gameplay--mechanics)
- [Controls](#controls)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Licence](#licence)
- [Support and contact](#support-and-contact)

## Highlights

- **Play Solo or Party Online** — Practise a single race, a **Grand Prix** cup, or a **time trial against your own ghost** (`/practice`), or spin up a 4-letter online room (`/play`) for up to **8 human racers** plus CPU grid fillers, racing single races or a full Grand Prix.
- **Tune Every Race** — `1–3` laps, `0–7` CPU rivals on **easy / normal / hard**, **50 / 100 / 150cc** engine classes, items **off / classic / all seven**, and eight named kart paints, plus three paints and two drivers to earn from Grand Prix results.
- **Rooms That Run Themselves** — A ready check before every race, rejoin mid-race after a refresh, late joiners and finished racers watching in 3D, quick reactions, a QR invite, and host tools to remove a racer, hand over the host or lock the room. Hosts can list a room on **quick play** so strangers can find it; the list shows codes and counts, never names.
- **One Shared Rulebook** — Practice and online rooms both run every race through [`RaceSession`](packages/game/src/session.ts). No duplicated physics loops, lap counters, or scoring paths.
- **Instant Feel + Authoritative Rooms** — Local client prediction makes steering feel immediate while the [`KartRoom`](apps/worker/src/room.ts) Durable Object ticks at **10 Hz**, persists state to SQLite KV before acknowledging actions, and cleans up idle rooms after 6 hours.
- **Built for Any Device** — Full keyboard with remappable keys, adaptive multi-touch mobile controls (thumb pad or slider, swappable sides, vibration haptics), and standard gamepad support with configurable sensitivity and deadzone.
- **Learn, Tune, Install** — A six-step **driving school** (`/school`) for new racers, a **settings page** (`/settings`) for graphics, shadows, camera distance, sound, controls, reduced motion and colour-blind-safe kart paint, and an **installable app** whose practice races work offline. Results open on a 3D podium under confetti.
- **Adaptive Graphics & Synthesised Audio** — Live frame-health probing scales pixel ratio and VFX budgets automatically (`Auto` / `High` / `Low`). Every sound is generated in code with Web Audio: an original soundtrack (a menu theme, one theme per track and a podium theme), 30 sound effects for drifts, boosts, items, bumps and laps, and an engine note that follows your speed. Music and effects have their own volume, with mute, remembered per browser.

---

## Tracks

All eight courses are original layouts built from shared geometry that drives the 3D road mesh, minimap, surface detection, and swept wall boundaries alike. The newer three add shortcuts that only pay off with a boost, an alternate route, boost lanes, jump pads, wide-swinging hazards and a narrow bridge, each with its own scenery and music.

<div align="center">
  <img src="docs/assets/tracks.svg" alt="Kart Party tracks: Party Ring, Parkside, Harbour Hairpins, Neon Blocks, Summit Switchback, Orchard Loops, Pocket Circuit and Sunset Strand" width="100%" />
</div>

| Track                 | ID              | Difficulty | Layout                                                             | Lap Length | Item Boxes | Track Features                                                 | Lap Cap |
| :-------------------- | :-------------- | :--------: | :----------------------------------------------------------------- | :--------: | :--------: | :------------------------------------------------------------- | :-----: |
| **Party Ring**        | `party-ring-v1` |   `Easy`   | Banked circular loop (`128` segments)                              |   ~264 m   |     18     | 1 boost · 1 ramp · 1 hazard                                    |  45 s   |
| **Parkside**          | `parkside-v1`   |  `Medium`  | Wide straights, 40 m bends & S-curve (`72` segs)                   |   ~659 m   |     18     | 1 boost · 1 ramp · 1 hazard                                    |  180 s  |
| **Harbour Hairpins**  | `harbour-v1`    |   `Hard`   | Dock straight, twin hairpins, chicane & sweeper (`125` segs)       |   ~947 m   |     21     | 1 boost · 1 ramp · 1 hazard                                    |  180 s  |
| **Neon Blocks**       | `city-v1`       |   `Hard`   | Right angles round city blocks (`111` segs)                        |   ~823 m   |     21     | 2 boosts · 1 ramp · 3 sliding barriers · gravel shortcut       |  180 s  |
| **Summit Switchback** | `summit-v1`     |   `Hard`   | Two hairpins up, a long descent over a bridge (`256` segs)         |   ~918 m   |     18     | 2 boosts · 2 jump pads · 2 boulders · bridge · gravel shortcut |  180 s  |
| **Orchard Loops**     | `orchard-v1`    |  `Medium`  | Technical loop round the orchard, two lines through the press yard |   ~755 m   |     21     | 2 boosts · 1 ramp · 2 hazards · alternate route                |  180 s  |
| **Pocket Circuit**    | `pocket-v1`     |   `Easy`   | Short sprint round the village green                               |   ~598 m   |     15     | 1 boost · 1 ramp · 1 hazard                                    |  180 s  |
| **Sunset Strand**     | `beach-v1`      |   `Easy`   | Long seafront loop round a headland (`153` segs)                   |  ~1143 m   |     24     | 3 boost lanes · 1 dune jump · boardwalk with a crab            |  180 s  |

---

## Gameplay & Mechanics

<details open>
<summary><strong>Core Racing Mechanics</strong> — Rocket starts, 3-tier drifts, slipstream drafting &amp; glider ramps</summary>

| Mechanic                 | How it Works                                                                                                                            | Key Values                                                                                   |
| :----------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| **Rocket Start**         | Press throttle right as **GO** lands (controls lock during the 3 s countdown)                                                           | `≤ 600 ms`: **Perfect** (1,000 ms Super boost) · `≤ 1,200 ms`: **Good** (600 ms Mini boost)  |
| **3-Tier Drift Boost**   | Hold **Drift** while steering at speed; steer into the bend to charge up to `1.5×` faster, counter-steer to widen without losing charge | **Mini** `700 ms` (600 ms) · **Super** `1,400 ms` (900 ms) · **Ultra** `2,400 ms` (1,200 ms) |
| **Slipstream Drafting**  | Tuck `2.5–16 m` behind a kart going `≥ 12 m/s` (`2.6 m` wake half-width)                                                                | Charges in `1,000 ms` → `1,600 ms` reduced drag (`0.7×` drag, ~12% higher top speed)         |
| **Glider Ramps**         | Hit a ramp to launch airborne; hold throttle to deploy the glider or tap brake to fold and drop fast                                    | Glide gravity `3.8` vs folded `12`; boosts & drift reset safely on landing                   |
| **Boost Pads & Hazards** | Boost pads trigger a `900 ms` tier-2 boost; moving hazards oscillate smoothly with active simulation time                               | Hazard hit trims speed to `45%` with a `1,500 ms` cooldown                                   |
| **Off-Road & Recovery**  | Cutting onto sand keeps ~60% top speed and pauses drift charging; press **Recover** to reset cleanly to the track                       | Recovery has a `2,000 ms` cooldown                                                           |

</details>

<details>
<summary><strong>Modes &amp; Progression</strong> — Grand Prix cups, ghost time trials, engine classes &amp; records</summary>

| Mode / Option      | How it Works                                                                                                                                                                   |
| :----------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Single race**    | One race on any track, solo or online                                                                                                                                          |
| **Grand Prix**     | Races in cup order (**Starter**, **Hairpin**, **Coast** and **Neon** cups, or the six-race **Grand Tour**) scoring `15-12-10-8-6-4-2-1`; ties split on countback; final podium |
| **Time trial**     | Practice with `0` CPU rivals races a ghost of your best run, with a split at every lap; a new best saves a new ghost                                                           |
| **Engine class**   | `50cc` (`0.82×` top speed), `100cc` (default), `150cc` (`1.16×`); power scales with the cube so grip and turning stay the same                                                 |
| **CPU difficulty** | **Easy** `0.82×`, **Normal** `1×`, **Hard** `1.12×` pace on each CPU's personal skill                                                                                          |
| **Records**        | Best race and best single lap per track, lap count and engine class, saved in this browser                                                                                     |

</details>

<details>
<summary><strong>Items &amp; Power-Ups</strong> — Off, classic or all seven, with catch-up luck</summary>

Races choose an item mode: **Off**, **Classic**, or **All** (the default). Classic is the three-item rotation below (item boxes respawn after `8 s`):

| Item              | Effect                                       | Duration / Behaviour                                  |
| :---------------- | :------------------------------------------- | :---------------------------------------------------- |
| **Turbo**         | Instant top-tier speed burst                 | `1,200 ms` turbo boost                                |
| **Bubble Shield** | Absorbs the next oil slick or projectile hit | Lasts `5,000 ms` or until triggered                   |
| **Oil Slick**     | Drops a hazard `3 m` behind your kart        | Persists for `8,000 ms`; slows victims for `1,600 ms` |

> [!NOTE]
> **All** adds the [v2 item & projectile ruleset](packages/game/src/kart/kart-powers.ts): `Tennis ball` wall-bouncing shots, timed `Bomb` blasts, `Homing bolt` course-following locks and `Treats boost`, with position-weighted luck that hands catch-up items to racers at the back. See [docs/gameplay.md](docs/gameplay.md) for full tuning details.

</details>

<details>
<summary><strong>Drivers &amp; CPU Rivals</strong> — 6 procedural kart drivers &amp; 7 named CPU personalities</summary>

Every driver is a low-poly procedural rig built in Three.js using your screen palette:

| Style ID | Name               | Look                  |
| :------- | :----------------- | :-------------------- |
| `racer`  | **Racer**          | Full helmet and visor |
| `party`  | **Party animal**   | Birthday hat          |
| `royal`  | **Royalty**        | A crown, obviously    |
| `cap`    | **Weekend driver** | Backwards cap         |
| `dj`     | **DJ**             | Big headphones        |
| `bandit` | **Bandit**         | Bandana and goggles   |

Need to fill out a grid? Add `0–7` CPU drivers (**CPU Turbo Tess**, **CPU Drift Dev**, **CPU Mini Max**, **CPU Bonnie Boost**, **CPU Captain Kerb**, **CPU Lappy**, **CPU Ziggy Zoom**), each with deterministic route-lookahead steering and staggered skill levels (`0.80–0.95`), scaled by the race's difficulty (easy, normal or hard) and engine class.

</details>

---

## Controls

`useKartControls` merges keyboard, touch, mouse-steering, and gamepad channels through one input boundary and automatically neutralises held inputs on blur, tab switch, or modal dialogs.

| Action              | Keyboard               | Phone / Touch                | Gamepad                             |
| :------------------ | :--------------------- | :--------------------------- | :---------------------------------- |
| **Steer**           | `A` / `D` or `←` / `→` | Thumb pad or steering slider | Left stick (`15%` default deadzone) |
| **Accelerate**      | `W` or `↑`             | **A** pedal                  | `A` (button `0`)                    |
| **Brake / Reverse** | `S` or `↓`             | **B** pedal                  | `B` (button `1`)                    |
| **Drift / Boost**   | `Space`                | **R** pedal                  | `RB` or `RT` (buttons `5` / `7`)    |
| **Use Item**        | `E`                    | Item control                 | `X` (button `2`)                    |
| **Back to Track**   | `R`                    | Track recovery button        | `Y` (button `3`)                    |

> [!TIP]
> Open the in-race **Controls** panel to swap thumb-pad / pedal sides, switch between thumb pad and slider, tune steering response (`0.50×–1.50×`) and gamepad deadzone (`5%–40%`), or enable the optional mouse steering zone.

---

## Tech stack

| Layer     | What it uses                                                                                     |
| :-------- | :----------------------------------------------------------------------------------------------- |
| Client    | React 19, React Router 7, Tailwind CSS 4, Motion, Vite 8                                         |
| Race view | Three.js 0.186 for the track, karts and podium. Web Audio for music, effects and the engine note |
| Rules     | TypeScript 6 and Zod 4 in `@kart-party/game`. One `RaceSession` for practice and online          |
| Online    | Hono on Cloudflare Workers. One `KartRoom` Durable Object per room, with SQLite storage          |
| Quality   | Vitest in each workspace, Playwright against the production build, Prettier (`printWidth: 88`)   |

Node.js **22.12 or newer** (CI uses Node 24). npm workspaces only.

## Architecture

<div align="center">
  <img src="docs/assets/architecture.svg" alt="Kart Party Monorepo and Network Architecture" width="100%" />
</div>

### Workspace Layout

| Package                          | Workspace Name       | Stack & Role                                                                                                                                                                                    |
| :------------------------------- | :------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/game`](packages/game) | `@kart-party/game`   | Pure TypeScript simulation (`20 ms` physics step, swept walls, tracks, items, CPU AI), `RaceSession`, and Zod wire schemas. **Zero DOM, React, Three.js, or Worker APIs.**                      |
| [`apps/web`](apps/web)           | `@kart-party/web`    | React 19, React Router 7, Tailwind CSS v4, Motion, and Vite 8. All Three.js rendering, HUD, Web Audio, and controls live inside [`apps/web/src/kart`](apps/web/src/kart) behind `React.lazy()`. |
| [`apps/worker`](apps/worker)     | `@kart-party/worker` | Hono HTTP/WebSocket router + [`KartRoom`](apps/worker/src/room.ts) Cloudflare Durable Object with SQLite-backed KV storage. Serves the built SPA static assets alongside `/api/*`.              |

```text
.
├── apps/web          React client, Three.js race view, HUD, audio and controls
├── apps/worker       Hono Worker, KartRoom and the public-room directory
├── packages/game     RaceSession, tracks, items, CPU drivers and the wire protocol
├── docs              Architecture, protocol, gameplay, development and deployment
├── scripts           Release, deploy and asset-budget checks
└── .github           CI, issue forms, pull request template and code owners
```

### Engineering Invariants

- **Time is always injected** into `packages/game` (no `Date.now()` inside the game package) so every simulation tick and replay is deterministic.
- **Frames, not React state** — the 3D canvas reads race state via refs and `requestAnimationFrame` instead of triggering React renders every frame.
- **Room-scoped identity** — players receive a random token stored in tab `sessionStorage`; refreshing rejoins the same seat while a second tab joins as a new racer. No accounts or device fingerprints.
- **No `I` or `O` in room codes** — online rooms generate 4-letter codes from a 24-letter unambiguous alphabet (`ABCDEFGHJKLMNPQRSTUVWXYZ`).

---

## Getting Started

Requires **Node.js `>= 22.12.0`** and **npm** (uses npm workspaces exclusively — do not use pnpm or yarn).

```sh
# 1. Install dependencies across all workspaces
npm install

# 2. Start the full local dev stack (Vite + Worker + Durable Objects in workerd)
npm run dev
```

Open **`http://localhost:5180`**. Because `@cloudflare/vite-plugin` runs the real Worker and `KartRoom` Durable Object locally in `workerd`, online rooms work out of the box — open a second browser tab to join your own room. Local play does not need a Cloudflare login.

### Environment

Nothing in this repository reads a `.env` file, and no API keys belong in git.

| Name             | Where it is set                                            | Purpose                                                                             |
| :--------------- | :--------------------------------------------------------- | :---------------------------------------------------------------------------------- |
| `APP_ENV`        | [`apps/worker/wrangler.jsonc`](apps/worker/wrangler.jsonc) | `local` in development, `production` on the live Worker. Returned by `/api/health`. |
| `CLOUDFLARE_ENV` | [`scripts/deploy.mjs`](scripts/deploy.mjs)                 | Set to `production` for the production Vite build and `wrangler deploy`.            |

`npm run deploy` uses the Wrangler login on your machine (`npx wrangler login`). Keep API tokens out of the repository and out of issues.

### Available Scripts

| Command                           | Description                                                                       |
| :-------------------------------- | :-------------------------------------------------------------------------------- |
| `npm run dev`                     | Start Vite + local Cloudflare Worker & Durable Objects on `http://localhost:5180` |
| `npm run build`                   | Build production web bundle and Worker assets (`apps/web/dist`)                   |
| `npm run preview`                 | Preview the built app locally on port `4173`                                      |
| `npm run typecheck`               | Run TypeScript typechecking across all workspaces                                 |
| `npm test`                        | Run Vitest suites across `game`, `web`, and `worker` (Workers runtime)            |
| `npm run test:game`               | Run pure simulation & protocol tests in `@kart-party/game`                        |
| `npm run test:web`                | Run UI, controls, VFX, and renderer tests in `@kart-party/web`                    |
| `npm run test:worker`             | Run `KartRoom` Durable Object integration tests in `@kart-party/worker`           |
| `npm run test:e2e`                | Run browser smoke tests against the production build and local Worker             |
| `npm run check:assets`            | Check the gzip budgets for built client JavaScript                                |
| `npm run format` / `format:check` | Format or check formatting with Prettier (`printWidth: 88`)                       |
| `npm run check:release`           | Check that workspace versions, the lockfile and release notes agree               |
| `npm run release -- patch`        | Tag a release. Use `minor` or `major`, and `--no-push` to commit without pushing  |
| `npm run icons`                   | Redraw the PWA icons in `apps/web/public/icons` from the favicon shapes           |
| `npm run track-art`               | Redraw `docs/assets/tracks.svg` from the real course geometry                     |
| `npm run deploy`                  | Build against `CLOUDFLARE_ENV=production` and deploy via `wrangler deploy`        |

### Deploying to Cloudflare

Configuration lives in [`apps/worker/wrangler.jsonc`](apps/worker/wrangler.jsonc), targeting the `production` environment on `kart.humza.website`.

```sh
npx wrangler login
npm run deploy
```

---

## Documentation

| Guide                                                   | What You Will Find                                                                                                                                                                                |
| :------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [**Architecture Deep Dive**](docs/architecture.md)      | `RaceSession` lifecycle, `KartRoom` Durable Object alarm loop, SQLite persistence, room-authoritative crossings and finishes (legacy device-timed races removed), and adaptive Three.js rendering |
| [**HTTP & WebSocket Protocol**](docs/protocol.md)       | REST endpoints, WebSocket upgrade flow, all Zod-validated `ClientMessage` & `ServerMessage` payloads, and rate limits                                                                             |
| [**Gameplay & Tuning Reference**](docs/gameplay.md)     | Physics constants, drift & slipstream math, launch timing, item weights, track specs, and CPU roster                                                                                              |
| [**Development**](docs/development.md)                  | Local workflow, where to change the rules, the client and the room, and how the test suites fit together                                                                                          |
| [**Deployment**](docs/deployment.md)                    | How the live Worker on `kart.humza.website` is built and published                                                                                                                                |
| [**Performance**](docs/performance.md)                  | Measured bundle, offline-cache, adaptive-quality and room-load numbers, with real-device checks still to confirm                                                                                  |
| [**Release checklist**](CONTRIBUTING.md#release-checks) | The checks to run against a release commit, including fresh-profile, offline, update and small-phone passes                                                                                       |
| [**Contributing Guide**](CONTRIBUTING.md)               | Workspace rules, British English copy guidelines, verification checklist, and PR expectations                                                                                                     |
| [**Third-Party Notices**](THIRD_PARTY_NOTICES.md)       | Provenance notes and MIT attribution for the adapted kart handling model                                                                                                                          |

---

## Provenance

The race logic, track geometry, renderer, and controls began as the kart mini-game in a private birthday-party project by the same author. The kart handling model (`stepDriver` speed damping, turn damping, and release-to-boost structure) credits an MIT-licensed open-source kart controller — see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) for the full attribution notice. None of that project's tracks, kart models, or other assets are used here.

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before you open one, and the [Code of Conduct](CODE_OF_CONDUCT.md) for how we treat each other. Coding agents working in this repository should also follow [AGENTS.md](AGENTS.md).

## Licence

Kart Party is released under the [MIT Licence](LICENSE). Copyright (c) 2026 Humza Butt.

Third-party notices for the adapted handling model, and for npm dependencies, live in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Support and contact

- **Play:** [kart.humza.website](https://kart.humza.website)
- **Bugs and ideas:** [GitHub issues](https://github.com/Hum2a/kart-party/issues)
- **Security:** [SECURITY.md](SECURITY.md) — please report vulnerabilities in private
- **Maintainer:** [Humza Butt](https://github.com/Hum2a) (`Hum2a`)

More ways to get help are in [SUPPORT.md](SUPPORT.md).
