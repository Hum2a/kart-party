# Changelog

All notable changes to Kart Party are recorded here. The player-facing notes
shown in the game live in
[`apps/web/src/releases/releases.json`](apps/web/src/releases/releases.json).
This file follows the spirit of [Keep a Changelog](https://keepachangelog.com/)
and the project uses [semantic versions](https://semver.org/).

## [Unreleased]

### Security

- Patched production dependencies: zod 4.6.7, react-router 7.18.7 and hono
  4.13.27. `npm audit --omit=dev` no longer reports high or critical findings.

### Removed

- The legacy device-timed (`device-v1`) race path. The room is now the only
  authority for crossings, lap times and finishes in every race: browsers send
  driving intents and the room records the result. Inputs no longer carry a
  reported pose and there is no client finish report. A stored device-timed
  race returns its room to the lobby instead of resuming, and an old client
  sending a pose or finish report is refused and must reload.

## [0.2.0] - 2026-11-29

The first tagged release. Tagged as `v0.2.0`.

### Added

- In-app release notes, a `/whats-new` page, and a release script that keeps
  workspace versions, the lockfile and those notes together.
- Quick Play lists open rooms by code and count, without player names.
- Time Trial records and ghosts, separate from casual practice, with items and
  CPU rivals off. A Grand Prix can be resumed between rounds.
- A lightweight map you can keep driving with if the 3D view fails to load.
- Installed copies can read the release notes offline.

### Changed

- The room records finishes and lap times. Refreshing during a race returns you
  to a reserved seat.
- Hosts can run a Grand Prix under one set of cup rules. Expired invites explain
  what happened.
- Home and Settings show the version that was built.

### Fixed

- In phone-timed races the room adopts the phone's pose when the report moves
  forward in time and stays on the course. That stops the room's own copy
  getting stuck on a barrier while the phone has already driven on.
  (Historical note for this release: phone-timed races were later removed;
  see Unreleased above.)

## [0.1.0] - 2026-11-25

The first public game, as recorded in the in-app notes. The commits landed from
23 to 25 November 2026 and were not given a git tag. The live site
[kart.humza.website](https://kart.humza.website) was first deployed on 23
November.

### Added

- Shared race rules in `@kart-party/game`: original tracks, driving, items and
  CPU rivals, with time injected into the simulation.
- Online rooms on a Cloudflare Worker. `KartRoom` is a Durable Object. Browsers
  send intents; the room owns the roster, host, clock and results.
- The React and Three.js client: practice, online play, and a race view that
  stays off the home page until a race starts.
- Every item, CPU difficulty, kart paint, Grand Prix cups, ghost time trials and
  50 / 100 / 150cc engine classes.
- Music and sound effects synthesised in the browser.
- Settings, driving school, a results podium, shadows and an installable app
  whose practice races work offline.
- Three further courses, with shortcuts and course features, and cosmetics
  earned from Grand Prix results.

[Unreleased]: https://github.com/Hum2a/kart-party/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Hum2a/kart-party/compare/8147eb4...v0.2.0
[0.1.0]: https://github.com/Hum2a/kart-party/compare/71ac76d...8147eb4
