# Kart Party roadmap

The goal is a complete kart racer: everything the open-source Mario Kart .js projects
had (mustache-dev/Mario-Kart-3.js and its fork Nathan-Richard-21/mario-kart-js), done
properly, plus the modes, polish and online features that make it a whole game.

Kart Party stays an original game. Its mechanics are the genre's, but its look, names
and content are its own.

## Never carried over

These were in the upstream projects but belong to Nintendo or to unclear sources:

- The Mario circuit model, the kart and witch models, and the wheel model.
- The Mario Kart font, the SNES and wallpaper images, and the Mario Kart Wii soundtrack.
- Any Nintendo character, item or track name, such as "red shell" or "banana".

The replacements are original:

- Tracks and karts are procedural, drawn in code.
- Items have their own names: Bubble shield, Homing bolt, Tennis ball, Bomb, Oil slick, Turbo and Treats.
- Music and sound effects are synthesised in code.

## Every upstream feature and where Kart Party stands

Status key:

- **Done**: shipped and switched on.
- **Built**: the code exists and is tested, but it is not switched on yet.
- **Planned**: listed in a phase below.
- **Not carried**: deliberately left out (see above).

| ID  | Upstream feature                               | Kart Party                                                                                            | Phase |
| --- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----- |
| K01 | Circuit and kart models                        | Original procedural tracks and karts. Upstream models not carried                                     | done  |
| K02 | Wheel spin, steering, ground-following chassis | Done: procedural kart roll and steering pose                                                          | done  |
| K03 | Animated driver variants                       | Done: six driver styles with lean, look-back and wave                                                 | done  |
| K04 | Hop, lean and slip pose                        | Done                                                                                                  | done  |
| K05 | Drift charge, three boost tiers                | Done, room-authoritative                                                                              | done  |
| K06 | Chase camera with boost response               | Done                                                                                                  | done  |
| K07 | Dirt and tyre dust                             | Done, quality-scaled                                                                                  | done  |
| K08 | Exhaust smoke                                  | Done, quality-scaled                                                                                  | done  |
| K09 | Drift sparks and glow bursts                   | Done, quality-scaled                                                                                  | done  |
| K10 | Rear-wheel glow                                | Done, quality-scaled                                                                                  | done  |
| K11 | Drift arcs                                     | Done, quality-scaled                                                                                  | done  |
| K12 | Boost trails                                   | Done, quality-scaled                                                                                  | done  |
| K13 | Boost flames                                   | Done, quality-scaled                                                                                  | done  |
| K14 | Skid marks                                     | Done: pooled, surface-aligned marks from drifting rear wheels that fade after 4 s                     | done  |
| K15 | Confetti                                       | Done for finishes and podium                                                                          | done  |
| K16 | Shared VFX emitter                             | Done (bounded, pooled)                                                                                | done  |
| K17 | VFX authoring bench                            | Planned as a dev-only page                                                                            | 7     |
| K18 | Gradient sky, sun, horizon                     | Done in the daylight look                                                                             | done  |
| K19 | Environment lighting                           | Done in the daylight look                                                                             | done  |
| K20 | Following shadows                              | Done: a soft disc under every kart, one draw call; Auto turns it off at low detail                    | done  |
| K21 | Colour grading                                 | Done in the daylight look                                                                             | done  |
| K22 | Boost wind lines, chromatic response           | Done at higher graphics settings                                                                      | done  |
| K23 | Lens dirt                                      | Built; off by default                                                                                 | 1     |
| K24 | Bloom                                          | Done, quality-gated                                                                                   | done  |
| K25 | AO and tilt-shift                              | Built; off by default                                                                                 | 1     |
| K26 | Static scenery collision                       | Done (swept walls)                                                                                    | done  |
| K27 | Collision bounce and stun                      | Done (bounce profile)                                                                                 | done  |
| K28 | Touch steering and buttons                     | Done                                                                                                  | done  |
| K29 | Keyboard and gamepad                           | Done                                                                                                  | done  |
| K30 | Mouse steering                                 | Done (opt-in)                                                                                         | done  |
| K31 | Item and recovery shortcuts                    | Done (E, R, X, Y)                                                                                     | done  |
| K32 | Loading, progress, retry                       | Done                                                                                                  | done  |
| K33 | Ready check and 3-2-1-GO                       | Done: everyone but the host ticks ready before the host can start; readiness clears each race         | done  |
| K34 | Race HUD and results                           | Done: results open on a 3D podium of the top three, waving, under confetti                            | done  |
| K35 | Time-trial mode                                | Done: time trial (no CPUs) races your saved ghost with lap splits                                     | done  |
| K36 | Best laps and records                          | Done: best race and best lap per track, laps and engine class; ghost saved on a new best              | done  |
| K37 | Minimap and navigation                         | Done                                                                                                  | done  |
| K38 | Multiplayer with visible opponents             | Done (rooms of 8, nearby karts)                                                                       | done  |
| K39 | Spectator cameras                              | Done: late joiners and finished racers follow any kart in 3D, or watch an overview                    | done  |
| K40 | Item boxes, turbo, shield, oil                 | Done                                                                                                  | done  |
| K41 | Tennis-ball projectile                         | Done in All items                                                                                     | done  |
| K42 | Bomb                                           | Done in All items                                                                                     | done  |
| K43 | Homing projectile                              | Done as Homing bolt in All items                                                                      | done  |
| K44 | Treats                                         | Done as Treats boost in All items                                                                     | done  |
| K45 | More tracks                                    | Done: six originals, with shortcuts, an alternate route, boost lanes, jump pads and a bridge          | done  |
| K46 | Mode menus, tutorial, controls help            | Done: a six-step driving school, and a settings page with key remapping                               | done  |
| K47 | Sound effects and music                        | Done: synthesised soundtrack (menu, six tracks, podium) and 30 effects, with music and effects volume | done  |
| K48 | Installable, offline practice                  | Done: installable app; practice and the driving school work offline                                   | done  |
| K49 | Preload, performance, lifecycle                | Done (adaptive graphics, lazy engine)                                                                 | done  |
| K50 | Debug tools                                    | Planned as dev-only overlays                                                                          | 7     |
| K51 | Dependencies and attribution                   | Done (notices kept)                                                                                   | done  |

## Phases

### Phase 1: switch on what is built (done)

- Effects on by default: dust, exhaust, glow, arcs, trails, flames, confetti. The
  graphics setting still scales them down on slow devices.
- A real sky and lighting look ("daylight" with tone mapping) instead of the flat
  colour. Bloom, wind lines and chromatic response only at higher graphics settings.
- All seven items: Turbo, Bubble shield, Oil slick, Tennis ball, Bomb, Homing bolt
  and Treats. Item boxes favour catch-up items for racers at the back. Setup offers
  items **off**, **classic** (turbo, shield, oil) or **all**.
- CPU difficulty: easy, normal or hard.
- Kart paint: each racer picks one of eight colours, shown on their kart and badge.

### Phase 2: modes (done)

- **Grand Prix**: three or more races in a row with points (15, 12, 10, 8, 6, 4, 2,
  1), a running table between races and a final podium. Solo against CPUs, and
  online for rooms.
- **Time trial**: race against your best run and compare lap splits. A local ghost
  stores sampled position and heading, and playback interpolates the samples.
  Ghosts are kept in the browser.
- **Engine classes**: 50, 100 and 150 speed classes that scale top speed and CPU pace.

### Phase 3: sound (done)

- Original synthesised music per track and for the menus. No samples.
- Effects: drift charge and release, each boost tier, item box, each item use and
  hit, wall bump, lap, final lap, countdown, finish and podium fanfare.
- Separate music and effects volume, plus mute, remembered per browser.

### Phase 4: online (done)

- Ready check before the countdown.
- Rejoin a running race after a refresh or a dropped connection.
- Spectators and late joiners watch in 3D (follow any racer, or an overview), then
  join the next race.
- Emotes and quick reactions in the lobby and during the race.
- The host can kick a player, transfer host, and lock the room.
- Room link QR code for phones.
- An optional public quick-play list of open rooms.

Races use room-authoritative crossings and split times. The legacy device-timed
path is removed: a stored device-timed race returns its room to the lobby and
old clients must reload.

### Phase 5: presentation (done)

- Podium scene with confetti and the top three karts.
- Skid marks (K14) and quality-gated shadows (K20).
- First-run tutorial ("driving school") covering accelerating, drifting, boosting,
  items and recovery, each as a short guided step.
- A settings page: graphics, audio, controls (remap keys, steering sensitivity,
  swap touch sides), camera distance, reduced motion, and colour-blind-safe kart paint.
- Installable app (PWA) that can play practice offline.

Notes from building it: skid marks were already built and switched on, so this phase
checked them rather than rebuilding them. Shadows are a soft disc under each kart rather than
shadow maps, which keeps them to one draw call for a full field of 80. The podium is a small
scene of its own, loaded with the results. The offline worker generates a cache for
each build. An update waits until the previous build's game tabs close, so an active
race can continue to use its original assets.

### Phase 6: content (done)

- At least three more original tracks, each with a strong identity: tight city
  blocks, a mountain switchback with ramps, and a long beach loop with boost lanes.
- Shortcuts that need a boost or a Treat to make, and alternate routes.
- More course features: boost lanes, jump pads, moving hazards and narrow bridges.
- Cosmetic unlocks earned from Grand Prix results: new paints and driver styles.

Notes from building it: the three new courses (Neon Blocks, Summit Switchback, Sunset
Strand) are drawn from corner points that become arcs, and each has its own scenery
(towers, pines and peaks, palms and sea) and music. A shortcut is gravel that bogs an
unboosted kart down, so it only pays off with a boost; a test drives both lines to prove
it. Branch progress eases in from the main road so the existing lap gates accept it
unchanged. Unlocks are kept on the device, as there are no accounts. Two more cups and a
six-race Grand Tour use the new tracks.

### Phase 7: depth and tooling

- Kart-to-kart bumping with a weight stat, room-authoritative and deterministic.
- Global time-trial leaderboards per track, checked against plausible lap times and
  replayed from the submitted ghost before acceptance.
- Dev-only VFX bench (K17) and physics and collision overlays (K50).
- The garage tracks local results and unlocks. See the [improvement plan](improvement-plan.md) for remaining playtests and progression work.
