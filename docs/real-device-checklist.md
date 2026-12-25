# Real-device test checklist (`#84` / `KP-A01`)

Checklist for physical device testing on `kart.humza.website` (emulators cannot catch Safari audio unlock, real touch ergonomics, thermal throttling, or installed-PWA updates). **Template only** — leave `#84` open until all three device classes and installed-PWA checks are completed and findings are filed.

> Automated baseline already verified in PRJ-99: `npm test` (88 files / 573 tests) and `npm run check:assets` passed.

## Devices tested

| Device class | Model | OS version | Browser version | Orientation tested | Pass / Fail |
| --- | --- | --- | --- | --- | --- |
| iPhone (Safari) | `_` | `_` | `_` | Portrait / Landscape | `_` |
| Small Android | `_` | `_` | `_` | Portrait / Landscape | `_` |
| Tablet (iPad / Android) | `_` | `_` | `_` | Portrait / Landscape | `_` |

## Per-device checks (repeat on each device)

### Loading & layout
- [ ] Home page loads cleanly over Wi-Fi and mobile data with no clipping or horizontal scroll.
- [ ] Safe-area insets (notch / home bar / rounded corners) do not cover HUD, pause, or touch controls.
- [ ] WebGL / 3D canvas fills the screen cleanly after rotating portrait ↔ landscape (no stuck aspect ratio or black frame).
- [ ] Text, countdown, lap counter, minimap, and projectile warning are readable at arm's length.

### Touch controls & gameplay
- [ ] Steering, accelerate/brake, drift, and item buttons respond reliably with multi-touch (steer + drift + item at once).
- [ ] Holding a thumb on controls does **not** trigger text selection, callout menus, rubber-band page scroll, or pinch-zoom.
- [ ] Complete at least 1 full race on **Sunset Strand** or **Neon Blocks** (checks heavier geometry/hazards).
- [ ] Frame rate stays playable after 5+ minutes (watch for thermal slowdown or stutter).

### Online room & backgrounding
- [ ] Create/join a room from the phone and start a race with at least one other player/device.
- [ ] Switch away for 10 seconds (lock screen or app switcher) and return: note whether the game recovers cleanly or shows a clear reconnect state.

### Audio & haptics
- [ ] Sound unlocks reliably on the first user gesture (especially iPhone Safari with Silent Switch off/on).
- [ ] Mute toggle persists across reloads and respects user choice.

## Installed PWA checks (Add to Home Screen)

- [ ] Install on at least one iOS device (Safari → Share → Add to Home Screen) and one Android device (Chrome → Install app).
- [ ] Launch from Home Screen icon in standalone mode (no stray browser chrome obscuring buttons).
- [ ] **Offline practice:** Enable Aeroplane Mode, launch installed app, and start + finish a solo Practice race.
- [ ] **Update flow:** After a new deploy, reopen the installed app and confirm it updates cleanly without stuck assets or console errors.
- [ ] **Audio unlock:** Sound plays on first tap inside the standalone installed app.

## Filing bugs (copy into a new issue using `bug_report.yml`)

Use [`.github/ISSUE_TEMPLATE/bug_report.yml`](../.github/ISSUE_TEMPLATE/bug_report.yml) and include:

- **Device & browser:** `_e.g. iPhone 15, iOS 18.2, Safari (standalone PWA)_`
- **Network / mode:** `_Wi-Fi / 4G / Aeroplane Mode (offline practice)_`
- **Track & player count:** `_e.g. Neon Blocks, 4 players_`
- **Screen recording / screenshot:** `_attach if possible_`
- **Console errors (if tethered):** `_paste any errors; never paste active room codes or tokens_`

## Closing `#84`

- [ ] Checklist run on at least one iPhone, one small Android, and one tablet
- [ ] Installed PWA offline practice, update, and audio unlock verified
- [ ] All bugs filed as GitHub issues and linked on `#84`
