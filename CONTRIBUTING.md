# Contributing to Kart Party

Thank you for helping improve **Kart Party**. This guide covers local setup, architectural guardrails, and how to submit clean pull requests.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Questions about using the game belong in [SUPPORT.md](SUPPORT.md). Please report vulnerabilities through [SECURITY.md](SECURITY.md), not in a public issue. Player-facing history lives in [CHANGELOG.md](CHANGELOG.md); day-to-day development and deployment notes are in [docs/development.md](docs/development.md) and [docs/deployment.md](docs/deployment.md).

## Prerequisites

- **Node.js `>= 22.12.0`**
- **npm** — this repository uses **npm workspaces only** (never `pnpm` or `yarn`).

```sh
npm install
npm run dev   # http://localhost:5180 (Vite + workerd Durable Objects)
```

---

## Workspace Rules & Conventions

Please respect the architectural boundaries documented in [AGENTS.md](AGENTS.md):

1. **One rulebook (`RaceSession`)** — Every race (solo practice or online multiplayer) must run through [`RaceSession`](packages/game/src/session.ts). Never introduce a parallel race loop, physics step, or scoring path.
2. **Authoritative online rooms** — Browsers send intents; [`KartRoom`](apps/worker/src/room.ts) owns the roster, host, phase, race clock, places, and wins, and persists state before acknowledging.
3. **Injected time only in `packages/game`** — Never call `Date.now()` inside [`packages/game`](packages/game). Keep it free of DOM, React, Three.js, and Worker APIs.
4. **Original content only** — Tracks, karts, drivers, and sounds are drawn/synthesised in code. Do not import or adapt assets, names, characters, or tracks from existing games (even renamed).
5. **Frames, not React state** — The 3D canvas reads race state via refs and `requestAnimationFrame`. Never call React `setState` every frame.
6. **Keep `three` isolated** — Keep all `three` imports inside [`apps/web/src/kart`](apps/web/src/kart) and behind `React.lazy()` so the landing page stays fast and lightweight.
7. **Player-facing copy** — Use **British English** (e.g., _Practise_, _chequered_, _metres_, _recognised_), ensure accessible controls, and honour `prefers-reduced-motion`.

---

## Before Opening a Pull Request

Run the full verification suite and make sure all checks pass without skipping or disabling tests:

```sh
npm run format:check
npm run check:release
npm run typecheck
npm test
npm run build      # required if web modules, assets, or Vite config changed
npm run check:assets
npm exec -- playwright install chromium
npm run test:e2e
```

To auto-format your changes with Prettier (`printWidth: 88`):

```sh
npm run format
```

> [!IMPORTANT]
> Never skip, `.only`, or delete a failing test to get green. Fix the underlying bug or ask in your PR description. Also, do not run `npm run deploy` unless explicitly requested by the repository owner.

CI uses Node 24 and installs the lockfile with `npm ci`. The browser suite launches
the built client with the local Worker and Durable Objects on port 4189. It stores
a trace, screenshot and video for failed runs in `test-results/`.

## Release a version

The full release candidate matrix, owner approval gates and rollback steps are
in [docs/release-checklist.md](docs/release-checklist.md). Only the owner
(Humza) approves, merges, tags, deploys or publishes a release.

1. Commit the tested game changes and prepend a player-facing entry to
   [release notes](apps/web/src/releases/releases.json). Give it the next version,
   a title, summary and a short list of changes. Use an ISO date if the release
   date is known. Add the same version to [CHANGELOG.md](CHANGELOG.md).
2. Run `npm run release -- minor --no-push` for a feature update. Use `patch`
   for a fix or `major` for a major release. The script creates an annotated tag
   and commits the notes, workspace versions and npm lockfile together.
3. Run the release checks against that commit, then push the branch and tag
   together. For example, use `git push --atomic origin main v0.2.0` for v0.2.0.
   Running the release script without `--no-push` does the push immediately.
4. Deploy with `npm run deploy` when the owner approves the release. Home and
   Settings show the version from the built game. The installed app can open
   `/whats-new` offline.
5. Prepare the GitHub Release notes with `npm run release -- --notes 0.2.0`,
   using the version you just tagged. The script prints the matching section
   of [CHANGELOG.md](CHANGELOG.md) and a `gh release create --draft` command.
   It does not run that command, and it does not publish a Release or an npm
   package. The owner publishes the draft.

## Release checks

The release candidate matrix and owner-run rollback runbook are in
[docs/release-checklist.md](docs/release-checklist.md). The manual passes below
are the evidence rows that cannot be replaced by automation.

- Run the checks above against the intended release commit.
- In a fresh browser profile, open the site, start a short practice race and create an online room. Join it on a second device, ready the racers and refresh one device during the race. Confirm the result and rematch.
- Install the app once. With the network disabled, reopen it and start practice and driving school. Restore the connection and confirm that a room can still be created and joined.
- Serve a newer build on the same origin while a tab from the previous build is in a race. Confirm that the active tab can continue, the home screen offers the update, and closing the older tabs allows the new build to take control.
- Check a small Android phone and iPhone Safari, including portrait, landscape and reduced motion.
