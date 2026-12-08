# Changelog

All notable changes to Kart Party are recorded here. The player-facing notes
shown in the game live in
[`apps/web/src/releases/releases.json`](apps/web/src/releases/releases.json).
This file follows the spirit of [Keep a Changelog](https://keepachangelog.com/)
and the project uses [semantic versions](https://semver.org/).

## [Unreleased]

Nothing waiting for a release.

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
