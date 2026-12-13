# Modes

- **Playlist:** a room mode with a seeded track rotation (`playlistTrack`), so
  the host just keeps pressing start. Points use the cup table in
  `packages/game/src/modes.ts`.
- **Daily challenge:** one seeded time trial per calendar date — same track,
  class, weather, mirror and laps for everyone — with a per-device streak.
- **Replays:** versioned, inputs-only format (`kartReplaySchema`). Playback
  re-runs inputs through `RaceSession`'s rulebook, so a replay can never
  disagree with the race it came from.
- **TV mode:** open a room link with `?tv=1` for a big leaderboard over the
  spectator view, for a shared screen while phones drive.
- **Battle arena (prototype):** lives/KO scoring lives in `modes.ts`
  (`createBattle`/`battleHit`) over the existing item rules. A full arena
  mode should reuse track geometry and the one rulebook; scoring is ready,
  the arena layout and respawn flow still need a playtest-led design pass.
