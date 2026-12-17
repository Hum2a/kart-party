# Development

Kart Party is an npm workspaces monorepo. Practice and online races share one
rulebook, `RaceSession` in `packages/game`. Read [AGENTS.md](../AGENTS.md) if
you are changing the code with an agent: it is the short form of the invariants
below. The longer map is [Architecture](architecture.md).

## Setup

- Node.js 22.12 or newer. Continuous integration uses Node 24.
- npm. Do not use pnpm or yarn.

```sh
npm install
npm run dev
```

The app is at <http://localhost:5180>. The Vite config starts the real Worker
and Durable Objects in `workerd`, so a second tab can join a room you create.
No Cloudflare token is required for that.

There is no `.env` file. `APP_ENV` is `local` in
[`apps/worker/wrangler.jsonc`](../apps/worker/wrangler.jsonc). Leave account
identifiers and API tokens out of commits.

## Where a change goes

| You are changing…                         | Start here                                      |
| :---------------------------------------- | :---------------------------------------------- |
| Physics, items, laps, CPU, cups, ghosts   | `packages/game`                                 |
| What crosses the wire                     | `packages/game/src/protocol.ts` and the schemas |
| The 3D view, HUD, audio, touch, gamepad   | `apps/web/src/kart`                             |
| Pages, settings, practice and room UI     | `apps/web/src` outside a per-frame React update |
| Rooms, the alarm, quick play, persistence | `apps/worker/src/room.ts`                       |

`three` stays inside `apps/web/src/kart`, and the canvas stays behind `lazy()`,
so the home page does not download the race view. The canvas reads the race
through refs and `requestAnimationFrame`. Do not put React state updates on
that loop.

`packages/game` must not call `Date.now()`, and it must not import DOM, React,
Three.js or Worker APIs. Callers pass the clock in. Online, the browser sends
intents. `KartRoom` owns the roster, host, phase, race clock, places and wins,
and it persists before it acknowledges. One Durable Object alarm ticks the race
and expires idle rooms.

Tracks, karts, drivers and sounds are drawn or synthesised in this repository.
Do not add assets, names, characters or courses from another game, even renamed.
Player-facing copy uses British English. Controls stay usable, and reduced
motion is honoured.

## Checks

```sh
npm run format
npm run typecheck
npm test
npm run build          # when the web graph, assets or Vite config changed
npm run check:assets
npm run test:e2e       # after: npm exec -- playwright install chromium
```

`npm test` runs Vitest in the game package, the web app and the Worker (the
Workers test runtime). `npm run test:e2e` plays the built client against the
local Worker. Failed browser runs leave a trace, a screenshot and a video in
`test-results/`.

Mobile visual baselines live in `tests/browser/__screenshots__/` and run in the
`mobile-iphone` (390 x 664) and `mobile-pixel` (412 x 839) Playwright projects.
Run just those with `npx playwright test --project=mobile-iphone --project=mobile-pixel`.
They capture Home, the practice setup, an online lobby, the race HUD and the
results screen. Baselines are rendered in Linux CI; update them with
`--update-snapshots` only in a pull request carrying the `update-screenshots`
label. The Checks workflow rejects screenshot baseline changes without it.

CodeQL analyses JavaScript and TypeScript on pull requests, on `main`, and
every Monday. Dependency review comments on pull requests once the repository
owner enables Settings → Code security → Dependency graph. Alerts are triaged
into issues. Neither workflow changes the code.

Do not skip a test, leave `.only` in, or delete a failing test to go green.

`npm run load-test` opens 50 rooms of 8 bots on the local Worker at
`http://127.0.0.1:5180`. Add `--spawn` to start `npm run dev` for the run and
stop it afterwards. The report lists connection errors, the gap between race
messages, and the memory of this process and of the dev server when it was
spawned. Any other host is refused. It is not part of continuous integration,
and it must not be pointed at the public site. One run of the defaults on
the build machine started all 50 rooms and 400 sockets with no connection
errors. The gap between race messages was 152 ms at the median and 219 ms at
the 95th percentile, against the 100 ms tick. The dev server's memory grew
from about 1.3 GB to 1.8 GB RSS.

`npm run check:assets` reads the production client build and fails when the
gzip size of the scripts in the home shell exceeds 180 KiB, or when any one
JavaScript chunk exceeds 195 KiB. It also fails if `robots.txt` or
`sitemap.xml` is missing from that build, or if the sitemap does not list
`/`, `/practice`, `/play`, `/school`, `/settings` and `/whats-new`. The Checks
workflow prints those sizes beside the same build of `main`. A larger number
is reported; only the ceilings fail the job.

The same workflow runs Lighthouse CI against `vite preview` on
`http://127.0.0.1:4173`. Nothing is uploaded to a public host. The asserted
run uses the desktop preset, because a simulated mobile run on the CI runner
lands well below the 97 measured on a phone. The floors are performance 90,
accessibility 95, best-practices 95 and SEO 90, and the robots.txt audit must
pass. Preview deploys stay off.

`npm run icons` redraws `apps/web/public/icons` from the favicon shapes.
`npm run track-art` redraws `docs/assets/tracks.svg` from the course geometry.
Run those when the mark or a course outline changes, and commit the output.

## Releasing

The version in the root `package.json` is the game version. Home and Settings
read it from the build. The steps, including the in-app notes and the tag, are
in [CONTRIBUTING.md](../CONTRIBUTING.md#release-a-version). Also add the version
to [CHANGELOG.md](../CHANGELOG.md). `npm run release -- --notes x.y.z` prints
that changelog section and a draft GitHub Release command. It does not publish
the Release or an npm package. `npm run deploy` is for the owner; see
[Deployment](deployment.md).

## Test coverage

Run `npm run coverage` from the repository root, or `npm run coverage -w @kart-party/worker`
to check one workspace. The existing Checks job runs the same unit test suites with coverage
enabled. The console prints the per-file results; each workspace also writes
`coverage/index.html` and `coverage/coverage-summary.json` locally. These output folders are
ignored by Git.

The game and web run V8 coverage. The Worker uses
[Istanbul because the Cloudflare Workers test runtime does not support native V8 coverage](https://developers.cloudflare.com/workers/testing/vitest-integration/known-issues/#coverage).
That lets the real Worker and Durable Object tests run in the same test runtime as before.

Coverage floors are per workspace, across implementation source, not targets for every
file. They start just below the baseline; raise them as tests improve rather than lowering them
to hide a regression.

| Workspace | Measured statements / branches / functions / lines | Minimum statements / branches / functions / lines |
| --------- | -------------------------------------------------- | ------------------------------------------------- |
| Game      | 91.53 / 84.34 / 89.61 / 92.67%                     | 91 / 83 / 89 / 92%                                |
| Web       | 71.86 / 65.17 / 66.01 / 72.90%                     | 71 / 64 / 65 / 72%                                |
| Worker    | 85.73 / 77.94 / 88.65 / 89.31%                     | 85 / 77 / 88 / 88%                                |
