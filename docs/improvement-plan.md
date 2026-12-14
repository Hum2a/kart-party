# Kart Party audit and improvement plan

Audit baseline: `5e489f5`, 28 November 2026. Status refreshed 14 December 2026; the numbered findings are kept as the dated audit record, with shipped items marked **Done** in their headings. The goal is a reliable browser party game that friends can join and race on their own devices, with enough solo depth to keep playing between sessions.

The first milestone should make an online result trustworthy and recoverable. Next, make joining, restarting and running a cup predictable. Improve driving, accessibility and performance before adding modes that depend on those foundations.

**Confirmed** means the behaviour was observed in the browser or follows directly from the current code. **Verify** identifies a failure risk or playtest question. **Planned** is an unfinished feature or a proposed extension. Priorities and acceptance targets are proposed for this project.

## Implementation status

The numbered findings below describe the audit baseline. The working implementation now records every race result on the room clock: the legacy device-timed (`device-v1`) pose-adoption and client finish-report path has been removed, a stored device-timed race returns its room to the lobby, and old clients sending a pose or finish report are refused and must reload. It also recovers saved room state and seats, validates and versions protocol messages, and repairs missing alarms on restore. Invite recovery, public-list renewals, setup-aware readiness, fixed cup rules, explicit retirement, moderation tools and clearer results have shipped. Practice has a dedicated Time Trial, separate records, a beginner entry, a garage and resumable cups. Playlist, daily challenge, replays, TV view, global time-trial leaderboards with replay validation, two further tracks (eight in total), kart bodies, bumping, weather and mirror variants have also shipped. The release checks cover the built client and local Worker, including offline launch and service-worker activation.

Headings marked **Done** mean the implementation has shipped; it does not close the device and playtest matrix. Keep that matrix open for physical iOS and Android, eight-player load, network jitter at the finish, driving and item balance, and full-course accessibility. Items still marked **Verify** need that real-device or playtest evidence even where supporting code has landed.

## P0 Race results and online reliability

### 01. Give the room final authority over crossings and times — Done

At the audit baseline, every new `RaceSession` used device timing. The finish reducer checks the report shape, driver status, lap count and race cap. It does not require the room's kart to have crossed the last gate, compare the reported time with the room clock, or verify each split against observed crossings. The room also adopted plausible device poses. That meant the result and some shared interactions depended on client observations. Drive the room's official simulation from sequenced intents and capture lap gates, finish and shared contact there. Keep immediate local prediction for feel, then reconcile with acknowledgements. Migrate practice to the same scoring path and provide a transition for already-running rooms.

**Accept when** recorded legitimate input finishes consistently under jitter, and stale or inconsistent reports cannot change places, points or wins. All clients agree on gates and results after reconnect. [Session creation and finish](../packages/game/src/session.ts#L98) · [Finish reducer](../packages/game/src/kart/kart.ts#L835) · [Pose adoption](../packages/game/src/kart/kart.ts#L425)

### 02. Confirm or recover a finish across disconnection — Done

The race screen marks a report sent before awaiting acknowledgement and has no retry path. It also locally stops driving when it detects the crossing. Losing the request or reply can strand the racer on a finish screen while the room still counts them as racing. Until authoritative crossings ship, retain the pending report by race and seat and resend after a successful rejoin with a bounded retry policy. Give settlement an idempotency rule so a lost response can be recovered from the durable result. With authoritative crossings, replace report retries with explicit reconciliation of the driver's final status.

**Accept when** disconnecting before send, after send, or after persistence still yields one result and one win increment, and the racer sees pending, confirmed or a specific final outcome. [One-shot report](../apps/web/src/kart/RaceScreen.tsx#L100) · [Acknowledgement handling](../apps/web/src/race/RaceView.tsx#L73) · [Room settlement](../apps/worker/src/room.ts#L714)

### 03. Handle expired invites and failed handshakes — Done

The Worker rejects a socket upgrade for a missing room with HTTP 404. The invite page relies on WebSocket close codes for terminal states. In local Chromium, opening a direct invite for a missing room left the screen on “Reconnecting to the room…” with no visible exit. Separately, manual join maps every failed lookup to “No room has that code”, including offline and server errors. Introduce a typed room lookup and a handshake deadline. Stop retrying for a confirmed expired room or terminal refusal. Offer retry and return to play for transient failures.

**Accept when** direct invites and manual joins handle invalid, expired, full, locked, offline and temporarily unavailable rooms with clear copy and a visible exit. [Worker upgrade](../apps/worker/src/room.ts#L182) · [Socket reconnect](../apps/web/src/live/room-socket.ts#L132) · [Manual lookup](../apps/web/src/api/rooms.ts#L25)

### 04. Define the finish deadline around the party — Done

The first human finish starts a fixed 30-second grace period keyed to that driver's reported time. CPU finishes do not open that window. A long course, mixed skill levels or a power-up setback can result in otherwise active players receiving a DNF, and the “Waiting for everyone” copy gives no deadline. Anchor a finish window to the room-observed event. Expose the remaining time and distinguish timeout, disconnect, voluntary retirement and removal. Test adaptive or host-selectable grace in casual rooms before choosing the default.

**Accept when** every screen uses the same deadline and gives the same reason for each DNF. Simulate fast and slow racers at 50cc and 150cc on short and long courses. [Grace calculation](../packages/game/src/session.ts#L165) · [Online finish copy](../apps/web/src/online/RoomPage.tsx#L213)

### 05. Use a single race-time contract — Verify

Practice, clock sync and rendering use wall time in several places. The room can display racing when its countdown alarm fires, while clients display GO against their clock estimate. Client prediction also bounds catch-up after suspension. Measure alarm lag, time sync drift, and first-input and rocket-start differences. Use monotonic elapsed time locally and an explicit room-clock mapping. Scope time samples to the current room connection. Define what a late tab should see and where launch eligibility begins.

**Accept when** test runs with a late alarm, asymmetric network latency, wall-clock changes and tab suspension finish without lost start input, repeated GO, negative timers or duplicate launch boosts. [Server clock](../apps/web/src/live/server-clock.ts) · [Room alarm](../apps/worker/src/room.ts#L670) · [Prediction](../apps/web/src/kart/self-prediction.ts#L327)

### 06. Treat reconnect as seat recovery — Verify

The room permits multiple sockets for the same identity, and identity recovery depends on a tab-scoped stored token. Reconnect semantics should cover browser crashes, storage failure, copied tab state and old/new connections overlapping. Choose one active driver connection per seat, retain an in-memory token for reconnect when storage is unavailable, and resume input with an explicit sequence baseline. Clear held controls when a seat loses its active connection. Give a racer a short reservation window and show how long it lasts.

**Accept when** a resumed driver gets the correct kart and stale connections cannot steer it. Cover several rapid reconnects, refresh, a suspended phone and reopening an invite on a second device. [Identity storage](../apps/web/src/live/identity.ts) · [Room disconnect and hello](../apps/worker/src/room.ts#L365) · [Input pacing](../packages/game/src/session.ts#L134)

### 07. Verify durable transitions under faults — Done

Room metadata, players and race snapshots are written through separate methods and the alarm is scheduled separately. There is a restore test, but the release gate should cover failure and eviction around race creation, settlement, a new round and lobby return. Document the durability guarantees, persist each logical transition together where needed, and derive or repair a missing alarm from the saved phase. Keep the single Durable Object alarm.

**Accept when** restarting at each transition boundary resumes the same phase and race or produces a single consistent result. Wins and cup rounds are counted once; restored revisions supersede pre-restart snapshots. [Storage and restore](../apps/worker/src/room.ts#L115) · [Race start](../apps/worker/src/room.ts#L576) · [Current restore coverage](../apps/worker/test/room.spec.ts#L331)

### 08. Version the browser and room protocol — Done

The browser parses JSON and casts it to `ServerMessage`, although a server-message schema exists. Cached builds and room deploys can coexist. Validate inbound envelopes, scope incoming frames to the active race and connection, and negotiate a small protocol version at hello. Profile validation of high-frequency payloads and retain compatibility with the previous deploy for the agreed window.

**Accept when** invalid, out-of-order and old-version messages cannot crash or roll back the client. An incompatible client sees a clear reload path and a supported client can finish the current race. [Browser message handling](../apps/web/src/live/room-socket.ts#L84) · [Wire schema](../packages/game/src/protocol.ts#L224)

## P1 The party flow

### 09. Keep open rooms visible — Done

Quick Play listings expire after 20 minutes. The room suppresses unchanged summaries, so a connected, listed lobby can disappear simply by waiting. Renew a listing at a bounded interval using the room's existing scheduling model, preserve freshness separately from sort order, and report the course actually being raced during a cup.

**Accept when** a connected, unchanged lobby stays discoverable beyond two expiry windows, and locked, full or empty rooms disappear promptly. [Room listing](../apps/worker/src/room.ts#L753) · [Directory expiry](../apps/worker/src/directory.ts) · [TTL](../packages/game/src/protocol.ts#L98)

### 10. Align available seats with rejoin and spectator rules — Done

The public count uses connected racers, while listing eligibility depends on total stored players. An eight-seat lobby with one disconnected player can accept a replacement by code but stays off Quick Play. Outside the lobby, the disconnected seat still counts against capacity and new spectators share that cap. Model connected racers, reserved seats and spectator capacity explicitly.

**Accept when** direct invites, room descriptions and Quick Play agree on whether the next person can race or watch. Verify roster cases at 7/8 and 8/8 in every phase. [Join capacity](../apps/worker/src/room.ts#L427) · [Listing eligibility](../apps/worker/src/room.ts#L757)

### 11. Make ready mean ready for the selected race — Done

Host settings changes can preserve ready flags. The room starts a three-second countdown without checking whether each browser has loaded the circuit. Separate agreeing to the setup from loading the race view. Reset ready status on material rules changes, preload the selected track, and add a bounded loading check with a map fallback. Expose the specific players and blockers to the host.

**Accept when** changing track or class updates readiness, cold clients get a fair start or clear spectator state, and one failed renderer cannot strand the room. [Room settings and readiness](../apps/worker/src/room.ts#L478) · [Race start](../apps/worker/src/room.ts#L576)

### 12. Make disconnects and moderation understandable — Done

Decide whether host transfer is immediate or follows a short reconnect window. Make leaving during a race an explicit retirement action. Document the boundary between “remove” and “block from this room” because the current kick allows a fresh join while the room is unlocked. Before promoting public rooms widely, add a local emote mute, appropriate create/join limits, and browser-origin and connection-lifecycle review. Keep invite sharing and moderation simple for friends.

**Accept when** hosts and racers see who has control, who can rejoin, and what removal does. Include a host refresh during countdown, departure during results and a repeat-join moderation case. [Host succession](../apps/worker/src/room.ts#L374) · [Kick semantics](../apps/worker/src/room.ts#L521) · [Room creation](../apps/worker/src/index.ts#L22)

### 13. Give Grand Prix a stable ruleset and participant policy — Done

The host can change laps, CPU count, difficulty, class and items between rounds without restarting the cup. New seats may enter subsequent rounds while the cumulative table keeps departed racers. Decide whether cups are fixed-field competitions or flexible parties and make the difference clear. Freeze competitive rules once round one starts. Allow casual late joiners as guests or scoring entrants under an explicit policy. Check the standings schema against the largest cumulative roster allowed by that policy.

**Accept when** every round uses the agreed rules, promotions from spectator are visible, and changing rules cannot silently alter a cup already in progress. [Settings mutation](../apps/worker/src/room.ts#L478) · [Cup aggregation](../packages/game/src/grand-prix.ts#L74) · [Table schema](../packages/game/src/protocol.ts#L149)

### 14. Make cup podiums agree with the standings — Done

Countback allows shared places. The 3D podium assigns first, second and third by array index, so tied drivers can be shown in distinct places. Zero-point racers who never finished can also appear on the podium. Pass actual places and finish eligibility through the projection. Choose a display for shared places and an explicit result if nobody qualifies.

**Accept when** the podium, accessible label, table and unlock policy agree for shared first, shared third and all-DNF cups. [Cup ranking](../packages/game/src/grand-prix.ts#L110) · [Podium projection](../apps/web/src/kart/podium.ts#L20)

### 15. Make rematches and results useful — Done

Show the current round, next track, lap splits, points earned this round and why someone did not finish. Keep a visible path to rematch, change the setup, share the invite and leave. After finishing, let players choose follow leader, follow a friend or overview. Keep a local practice setup on returning from results so tuning one setting does not require rebuilding the entire selection.

**Accept when** a new group can join, run two rounds, interpret the standings, change track and rejoin the lobby with no verbal instructions from the host. [Online results and lobby](../apps/web/src/online/RoomPage.tsx#L310) · [Practice setup lifecycle](../apps/web/src/practice/PracticePage.tsx#L51)

### 16. Make Quick Play work with a small community — Done

Quick Play is a listing with periodic refresh. Add a clear empty state, race/waiting filters and a one-step path to create a listed room. Show open seats and whether joining means waiting. Defer automatic matchmaking until enough parties use discovery to validate its wait times and rules.

**Accept when** a new player can tell whether they can race immediately, watch an active room, or start a room of their own. [Quick Play](../apps/web/src/online/QuickPlay.tsx)

## P1 Solo racing and first play

### 17. Make Time Trial an explicit mode — Done

Practice exposes Single race and Grand Prix as modes, with Time Trial hidden in the zero-CPU setting. Local recording treats any zero-CPU setup with recording enabled as a time trial, including cup races. Items are still selectable. Give Time Trial its own entry and rules, disable random items for standard timed runs and let solo races and cups use their own setup.

**Accept when** selecting Time Trial reliably starts a clean timed run, choosing zero CPU in a cup has a predictable effect, and players can see the mode and rules before GO. [Practice selector](../apps/web/src/practice/PracticePage.tsx#L175) · [Time-trial detection](../apps/web/src/practice/local-race.ts#L83)

### 18. Separate records by comparable rules — Done

The same record key covers CPU races, Time Trial and assisted item modes for a track, lap count and class. A fast item-assisted time can block a clean ghost from ever being saved until the combined best is beaten. Split standard Time Trial from casual results, identify the rules version and retain historical browser records in a clearly labelled category. Decide explicitly whether fastest single laps should be comparable across race lengths.

**Accept when** a CPU or item-assisted run never prevents a legitimate first Time Trial ghost, and the old best remains readable after migration. [Record key](../apps/web/src/practice/records.ts#L23) · [Recording and ghost eligibility](../apps/web/src/practice/local-race.ts#L111)

### 19. Make ghost saves truthful and useful — Done

The storage helper swallows failed writes, while the caller announces “ghost saved” once the function returns. The current replay is sampled position and heading data from the session, with no inputs for deterministic verification. Return a save outcome, keep the simple playback ghost for local use, and version new replays. Add ghost on/off, restart and split controls. Distinguish a previous best, a best lap and a live gap.

**Accept when** quota failures leave a visible accurate state, valid older ghosts still work, and final splits agree with results. Keep verification replay data a prerequisite for online rankings. [Record storage](../apps/web/src/practice/records.ts#L56) · [Ghost saving](../apps/web/src/practice/local-race.ts#L120) · [Ghost format](../packages/game/src/ghost.ts)

### 20. Pause the whole local clock and preserve the run — Done

Pause adjusts the GO timestamp on resume, while a separate timeout can switch the phase to racing during a paused countdown. Validate pause before GO, immediately after GO, before a gate and while hidden. Make countdown, sim, renderer, audio, inputs and transient HUD timers follow one paused clock. Add a deliberate restart action from a focused pause menu.

**Accept when** waiting 30 seconds in pause consumes zero race time, pre-GO pause resumes at the same countdown position, and an item or recovery action cannot advance a paused run. [Practice timer and pause](../apps/web/src/practice/local-race.ts#L149)

### 21. Separate beginner onboarding from full setup — Done

The first solo start asks players to pass name, drivers, paints, course and several rule settings. Offer one obvious beginner start with a short course, forgiving class and a small grid. Keep full setup available, remember the last choices per mode and surface driving school after the first repeated recovery or DNF as an optional route.

**Accept when** a first-time player can start a guided or default race in two actions from the homepage and an experienced player can return to their previous setup. [Home actions](../apps/web/src/home/HomePage.tsx#L41) · [Practice form](../apps/web/src/practice/PracticePage.tsx#L141)

### 22. Teach skills with short, repeatable exercises — Verify

Driving school exists. Check whether acceleration, drifting, releasing a boost, item use and recovery are clear using keyboard, touch and gamepad. Teach brake and reverse, racing lines and wrong-way recovery in contexts where the player can repeat the manoeuvre quickly. Make completion, hint, skip and retry clear. Base the wording on active control bindings.

**Accept when** a novice can intentionally perform each action, a remapped key is reflected in instructions, and a failed step can be retried without finishing a full lap. [Driving school](../apps/web/src/practice/DrivingSchool.tsx) · [Lesson rules](../apps/web/src/practice/school.ts)

## P1 Driving feel and track readability

### 23. Tune and test keyboard, touch and gamepad separately — Verify

Run the same set of corners, drifts, recoveries and item uses with each input method. Measure full-lock response, small corrections, time to steer from centre, release of held input on blur and drift while steering one-handed. Check hybrid touchscreen laptops and switching from keyboard to controller mid-race. Consider separate steering profiles when test results call for them.

**Accept when** each supported input can complete all courses and perform every driving action reliably. Steering and throttle release within the agreed input window after focus loss or controller removal. [Controls](../apps/web/src/kart/useKartControls.ts) · [Gamepad mapping](../apps/web/src/kart/gamepad.ts)

### 24. Set a race feel baseline from the six existing courses — Verify

For each course and class, record a clean CPU baseline, a first-time player run and a practiced player run. Track completion, unintended recoveries, time spent off-road, wrong-way warnings, average lap time and common crashes. Tune collision recovery, reverse, drift thresholds and class scaling from the results. Target Party Ring for brief onboarding, Parkside for linking corners, Harbour Hairpins for braking, Neon Blocks for line choice, Summit Switchback for ramp and bridge control, and Sunset Strand for high-speed route choice.

**Accept when** performance improves with practice, rough exits are recoverable and course difficulty has a visible explanation in setup. [Track catalogue](../packages/game/src/kart/kart-tracks.ts) · [Driving model](../packages/game/src/kart/kart-driving.ts)

### 25. Teach corner direction, surface and hazard through the scenery — Verify

Sweep every course from chase camera and map view. Check whether the next bend, inner and outer limits, gravel, safe recovery side and moving hazard are readable at 150cc on low quality. Add original course-specific chevrons, silhouettes and surface markings where anticipation is poor. Use shape and luminance as well as colour.

**Accept when** first-time players can tell which way to turn and why a shortcut slowed them, including on the bridge, at both Harbour hairpins and in Neon Blocks' tight turns. [Track dressing](../apps/web/src/kart/track-dressing.ts) · [Map](../apps/web/src/kart/KartMap.tsx)

### 26. Make shortcuts and alternate routes fair — Verify

Test entrances and exits from several headings, widths and speed classes, including ramp landings, rewinding across a boundary, and recovery after a failed cut. Benchmark shortcuts with and without boosts against a clean main line. Review how branched progress affects place, target selection and checkpoint feedback.

**Accept when** ordinary lanes give valid laps, worthwhile shortcut use is intentional, and no branch allows repeated checkpoint gain, unfair item collection or progress jumps. [Route projection](../packages/game/src/kart/kart-route.ts) · [Existing track tests](../packages/game/test/kart-expanded.test.ts)

### 27. Give AI distinct behaviour across classes — Verify

CPU route-following currently emits `drift: false`. Measure how often the pack bunches, misses racing lines, stalls in contact, completes close together or behaves the same across profiles. Build distinct lines, overtaking and recovery. Introduce CPU drift and branch choice in bounded, deterministic stages once they can complete courses reliably.

**Accept when** every CPU completes seeded sweeps across supported settings, difficulty bands separate reliably, and the AI can be raced using human-readable lines. [CPU controls](../packages/game/src/kart/kart-cpu.ts#L77)

### 28. Balance grid size and item pressure — Verify

Review the total grid, start slot spacing, human/CPU ordering and item-box supply across room sizes. Evaluate solo, two-player and full grids, with all items and classic enabled. Measure time slowed, hit chains, target choice and the frequency of meaningful comebacks. Tune catch-up distributions and hit immunity only after the official shared simulation is reliable.

**Accept when** an eight-human lobby with CPUs has a clear effective grid size, a fair start, predictable target feedback and no recurring multi-hit lockout in playtests. [Grid and simulation](../packages/game/src/kart/kart.ts) · [Item rules](../packages/game/src/kart/kart-item-rules.ts)

### 29. Make items readable before and after a hit — Verify

For all seven items, compare icon, name, sound and effect in the pickup, held, fired, incoming, shielded and hit states. Add or tune threat cues where the defender cannot react and check offscreen hazard clarity. Keep cues distinct in low graphics, reduced motion and muted play. Explain forward, rearward or automatic targeting in the help.

**Accept when** a player can identify what they hold, what hit them and what the shield blocked without relying on colour or sound alone. [Item controls](../apps/web/src/kart/PowerUpControl.tsx) · [Race feedback](../apps/web/src/kart/useRaceFeedback.ts)

### 30. Add kart-to-kart contact after authority is fixed — Done

The roadmap lists weighted kart contact. Prototype low-energy nudges, reliable separation when karts overlap, and clear effects before adding large impulses or gameplay-dependent weight classes. Decide whether ghosted grid starts or temporary ghosting after recovery improve dense starts. Make the shared rulebook the source for every contact.

**Accept when** swept contact prevents tunnelling, works deterministically with a full grid and cannot pin a driver against a wall. Compare casual starts with contact enabled and disabled. [Roadmap](roadmap.md#phase-7-depth-and-tooling) · [Existing wall contact](../packages/game/src/kart/kart-contacts.ts)

## P1 Accessibility and presentation

### 31. Verify small-screen race and lobby layouts — Verify

Test 320–430 CSS-pixel phone widths, phone landscape, safe areas, browser chrome resizing, large text and split screen. Check reach for steering, throttle, drift, item and recover, especially with swappable sides. Inspect connection banners, HUD and results for overlays that hide critical controls. Keep targets usable with more than one held pointer.

**Accept when** race controls remain visible and usable in both orientations on small physical phones and the lobby and results remain operable at 200% text zoom. [Race layout and safe areas](../apps/web/src/kart/kart.css#L1006) · [Touch controller](../apps/web/src/kart/TouchController.tsx)

### 32. Bring focus and navigation through pause, results and setup — Verify

Run keyboard-only and screen-reader passes on onboarding, race setup, lobby, pause, result and settings transitions. The practice pause panel has a dialog role; verify focus enters it, background controls are unavailable as appropriate, Escape resumes and focus returns. Test room errors and route transitions with readable announcements and a predictable next action. Add menu gamepad navigation only if the controller-only promise is adopted.

**Accept when** there is a clear tab order and visible focus throughout, essential race events are announced once, and all menus work without pointer input. [Practice pause](../apps/web/src/practice/PracticePage.tsx#L311) · [HUD](../apps/web/src/kart/KartRaceHud.tsx)

### 33. Audit motion, colour, HUD and cue redundancy — Verify

Check both the operating system preference and the in-game override. Inspect camera boost, shake, chromatic effects, transitions, countdown, results and confetti. Assess map and racer identity in colour-blind paint mode, and make cues distinguishable by symbols or text. Make lap, place and held item the most prominent racing information and reduce simultaneous messages.

**Accept when** reduced motion is respected in rendering and menus, critical labels can be read at racing speed, and colour and audio are optional for understanding state. [Reduced-motion preference](../apps/web/src/anim/use-reduced-motion.ts) · [Race presentation](../apps/web/src/kart/RaceScreen.tsx)

### 34. Make recovery from rendering and route failures consistent — Verify

The race view has a map fallback and the canvas handles WebGL context lifecycle. The app-level lazy routes have a loading fallback; add a runtime error boundary with a reload or safe return path. Test unavailable WebGL, a lost and restored context, a failed lazy chunk, and repeatedly switching renderer modes. Keep the room and the race controls usable if only 3D fails.

**Accept when** a renderer or lazy-load failure leads to an actionable screen and the user can return to play without clearing site data. [Map fallback](../apps/web/src/kart/KartDriverView.tsx#L108) · [WebGL lifecycle](../apps/web/src/kart/KartCanvas.tsx#L521) · [App routes](../apps/web/src/main.tsx)

### 35. Make sound and haptics play well on real devices — Verify

Measure first-tap audio unlock, countdown cue timing, background/resume, engine ducking under critical sounds and large simultaneous item events. Verify mute and separate volumes persist. Provide short haptics where supported, and keep visual feedback available when vibration or audio is disabled. Check the menu-to-race-to-podium mix at stable and poor frame rates.

**Accept when** audio never plays before a deliberate interaction, survives ordinary backgrounding, and countdown and impact cues remain distinguishable and optional. [Audio lifecycle](../apps/web/src/audio/mixer.ts) · [Race audio](../apps/web/src/kart/race-audio.ts)

### 36. Put players back in control of their next action — Done

Standardise what happens after a finish, DNF or disconnect. Give the local racer a clear state and a next action, offer splits and useful context in an expandable recap, and promote rematch or change race at the point of decision. Keep podiums short and skippable, with standings immediately available. Use original track and driver art throughout.

**Accept when** result actions are visible above the fold on a phone, and each race result can be interpreted with the 3D scene disabled. [Results table](../apps/web/src/race/ResultsTable.tsx) · [Recap panel](../apps/web/src/kart/KartRecapPanel.tsx)

## P1 Performance, offline support and release checks

### 37. Measure first-load and first-race costs separately — Done

The audited production build emits a 407.64 kB entry chunk (131.29 kB gzip) and a 742.37 kB driver rig chunk (189.02 kB gzip). These are build sizes. Measure actual transfers and parse/compile time before setting targets. Audit how the home page imports track previews and the shared game exports, and move preview-only data into small modules where measurements justify it. Preserve lazy loading for Three.js and preload the selected scene once a player commits to a race.

**Accept when** cold and warm home, lobby and race loads have measured budgets, home and lobby request no Three.js code, and a cold phone reliably gets the circuit or map before its start.

### 38. Keep the renderer smooth over a whole party session — Verify

Profile device CPU, GPU, memory and frame time by stage and quality tier. Capture full grids, projectile-heavy scenes, alternate routes, spectator mode and several rematches. Track quality-tier oscillation, retained resources and long frames; tune the existing adaptive path from those results.

**Accept when** the agreed baseline phone can sustain a playable frame rate for a full cup, GPU resources are released on race exit, and low quality preserves race-critical cues. Use 30 fps sustained on the baseline phone as an initial target and record frame-time percentiles. [Canvas renderer](../apps/web/src/kart/KartCanvas.tsx) · [Graphics policy](../apps/web/src/kart/graphics.ts)

### 39. Update the installed app without breaking active tabs — Verify

The service worker precaches all build assets, activates immediately and deletes old caches. A tab on a previous build can later request a lazy chunk that is no longer in its old cache. Test this explicitly. Use a coherent versioned app shell, retain a bounded set of old assets or coordinate activation, and show an update prompt between races. Consider separating the offline practice download from the first home visit if transfer measurements support it.

**Accept when** an old tab can complete a race during an update, installs can launch offline through home, practice and school, and room requests bypass offline caching. [Service worker generator](../apps/web/build/offline-worker.ts)

### 40. Add real-browser end-to-end regression coverage — Done

The suite already covers reducer rules, isolatable UI and Durable Object integration. Add a small browser suite for home → beginner race → finish → rematch, invite → ready → race → refresh → results, and offline practice. Test invalid invites, a disconnected finish, a late spectator becoming a driver and a cup with two rounds. Add desktop and mobile Chromium profiles and cover physical Safari and Android in the manual matrix.

**Accept when** tests drive the normal browser entry points against the local Worker, run repeatably with deterministic fixtures and capture diagnostics on failure. [Worker integration tests](../apps/worker/test/room.spec.ts) · [Web test configuration](../apps/web/vitest.config.ts)

### 41. Add CI and a reproducible release checklist — Done

The repository has issue and pull request templates and a release script. There is no checked-in GitHub Actions workflow at the audited revision. Add CI using the npm lockfile, a documented Node version and the workspace typecheck, test and build commands. Add a production-shaped smoke test alongside asset size, service-worker upgrade and protocol compatibility checks. Keep deployment an explicit owner action.

**Accept when** a clean clone can reproduce a release candidate and the protected branch checks catch regressions before a tag. [Workspace scripts](../package.json) · [Release script](../scripts/release.mjs) · [Contribution guide](../CONTRIBUTING.md)

### 42. Quantify room load and make faults diagnosable — Verify

Measure tick duration, delay between scheduled and actual ticks, socket bytes per racer, pending input, snapshot size, checkpoint writes and reconnect success. Compare two and eight players on both short and long tracks. Log race lifecycle, rejoin outcomes and settlement reasons with a short correlation ID, excluding names and session tokens. Define thresholds from measurements and capture a trace before changing broadcast cadence or persistence frequency.

**Accept when** a full room stays within its tick budget under expected network conditions, and a reported DNF or failed rejoin can be explained from bounded logs. [Room alarm and projections](../apps/worker/src/room.ts#L670) · [Worker configuration](../apps/worker/wrangler.jsonc)

### 43. Correct public descriptions and review stale roadmap entries — Done

The homepage says “Three tracks” and renders six course cards. The README intro also says three, then describes six below. The roadmap marks several Phase 1 features as awaiting activation while describing that phase as done. It describes ghosts as input logs while the implementation stores sampled poses. Update those descriptions and derive counts from the catalogue wherever possible.

**Accept when** the landing page, README, roadmap and actual mode and track selectors agree. [Homepage catalogue](../apps/web/src/home/HomePage.tsx#L60) · [README](../README.md) · [Roadmap](roadmap.md) · [Ghost format](../packages/game/src/ghost.ts)

## P2 Progression, content and tooling

### 44. Add personal stats and a visible garage — Done

Store races finished, best clean times, cups won, drift milestones and item achievements on the device. Expose unlock requirements and progress in one garage screen. Base rewards on meaningful driving outcomes, and decide whether solo cups or DNF-heavy cups should qualify. Keep cosmetics independent of performance until handling needs justify another system.

**Accept when** progress explains itself, persistence is schema-versioned and old unlocks survive an update. [Unlock rules](../packages/game/src/kart/kart-unlocks.ts) · [Unlock UI](../apps/web/src/unlocks/UnlockViews.tsx)

### 45. Persist and resume local cups — Done

Allow solo players to stop between Grand Prix rounds and resume their current cup. Save held settings, the next round and finished results. Save at round boundaries first, with a clear continue or abandon choice and a versioned record. Distinguish this from a mid-race restore.

**Accept when** reloading after any completed round restores exactly that score table and offers the correct next course. An older incompatible run has a clear recovery option. [Practice cup state](../apps/web/src/practice/PracticePage.tsx#L51)

### 46. Create diagnostics for track and effects authoring — Planned

The roadmap lists debug overlays and a VFX bench, and the source contains rehearsal helpers. Wire up a development-only view for wall geometry, checkpoints, branch progress, recovery points, AI line, input delay, collision events and quality budgets. Add seeded scenarios for drift, ramps, collisions and all seven items. Keep these tools outside normal player bundles where practical.

**Accept when** designers can inspect any course without driving a whole lap and can reproduce a visual or handling issue with a named seed and setup. [Development roadmap](roadmap.md#phase-7-depth-and-tooling) · [VFX rehearsal](../apps/web/src/kart/vfx-rehearsal.ts)

### 47. Prototype a quick party playlist before adding a new mode — Done

Use existing tracks and rules to build a short, host-led series with a vote or rotating track choice, quick rematches and clearly visible points. Test a one-lap playlist with casual groups. Consider elimination, teams or a separate arena mode only after measuring whether the ordinary race loop keeps groups together.

**Accept when** a typical group can play three short rounds in one session using the existing `RaceSession` entry point and understands who won the series.

### 48. Add new content where six courses leave gaps — Done

After tuning the current set, use completion and choice data to decide what to build. The catalogue has two easy, one medium and three hard courses, so prototype a medium technical circuit or a short alternative to Party Ring. Give each original course a visual landmark and mechanic that can be learnt quickly. Validate its geometry, minimap, AI, ghosts and mode compatibility before release. Consider reverse courses only once reverse geometry, gates and hazard timing work as deliberate variants.

**Accept when** a proposed course fills a documented gap and passes the same CPU, input and performance checks as the existing six. [Current tracks](../README.md#tracks)

### 49. Introduce global Time Trial rankings after replay validation — Done

Version course rules and capture sequenced inputs so the shared simulation can reproduce lap gates and times within a defined tolerance. Partition leaderboard entries by course, class and rules version. Define retention, reporting, submission limits and the minimum public identity needed. Existing pose-only ghosts can remain local playback records.

**Accept when** legitimate submissions replay reproducibly, inconsistent or obsolete submissions are rejected, and a physics update does not silently compare incompatible records. [Current ghost storage](../packages/game/src/ghost.ts) · [Roadmap](roadmap.md#phase-7-depth-and-tooling)

### 50. Decide what local multiplayer means for this game — Done

The current party model is a room with one racer per device. Validate demand for couch split-screen, a shared spectator display or both. Prototype the shared display first if hosts primarily want a TV view. Split-screen requires multi-controller routing, per-camera UI and a GPU budget on the same machine. Use a single session for every view.

**Accept when** the chosen prototype works through the same room and race rules, shares a clear join flow and meets the renderer budget before becoming a supported mode.

## Suggested delivery order

| Milestone               | Work                                                      | Exit check                                                                                                   |
| ----------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Reliable results        | 01–08, with the two-browser harness from 40 started early | A legitimate online race reaches one consistent result across loss, delay and restart.                       |
| Reliable parties        | 09–16, 34 and 41                                          | Friends can join, wait, ready, race, reconnect and rematch without a host workaround.                        |
| Strong solo loop        | 17–22, 36 and 43                                          | A new player can learn, finish a race and set a clean ghost without losing settings or misreading results.   |
| Playable across devices | 23–29, 31–33, 35 and 37–42                                | All six courses pass the course, device, network and shipped-update matrices.                                |
| More reasons to return  | 30 and 44–50                                              | Ship each extension against its own test and add competitive rankings only after deterministic verification. |

### Release candidate matrix

- **Race rules.** All six courses, each engine class, all supported lap counts, CPU difficulty extremes and item modes. Use deterministic automated coverage for combinations and focused playtests for readability and feel.
- **Party flow.** Two and eight players, private and listed rooms, room at capacity, host departure, mid-race join, refresh, device suspension, lost connection near the finish, rematch and a complete cup.
- **Devices and access.** Desktop keyboard and gamepad, small Android phone, iPhone Safari, Android and iOS installed app, low graphics, lost WebGL, reduced motion, colour-blind settings, text zoom and keyboard-only menus.
- **Operations.** Worker cold start and restart, old and new protocol during update, offline launch, asset and lifecycle smoke checks, `npm run typecheck`, `npm test` and `npm run build`.

### Baseline verification

- `npm run typecheck` passed across all workspaces.
- At the audit baseline, `npm test` passed all 475 tests across 68 files. Refreshed 14 December 2026: 541 tests across 82 files (web 302, worker 31, game 208). The browser UI tests in these counts use the test environment configured in the repository.
- `npm run build` passed for the client and Worker.
- Local Chromium confirmed six homepage course cards below the “Three tracks” heading, Time Trial inside the CPU setting, and a missing invite stuck on “Reconnecting to the room…”. A desktop host and an emulated 390 px phone guest reached a running race with a working 3D canvas. The guest recovered its seat after reload, but on one run the 3D view was still preparing when sampled 8.5 seconds after navigation committed, with the map fallback offered. Treat this as a local development smoke result. Physical-device compatibility, complete course playthroughs, online finish under network loss and production-scale load remain in the matrix above.
