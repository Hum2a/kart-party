# Performance: measured numbers

Measured 2026-12-13 on the build VM (Node 24, Vite production build).
Numbers are measured, never estimated; where a number needs a real phone or
a browser trace, that is said plainly and left for Humza's devices.

## Bundle (#24, #25, #26)

`npm run build && npm run check:assets`:

- Initial JavaScript: **173.3 KiB gzip** (budget tightened to 180 KiB).
- Largest chunk: driver-rig (three.js core + driver rigs) **742 kB raw /
  183.2 KiB gzip** (budget tightened to 195 KiB), lazy-loaded only when a
  race or podium opens — never on Home.
- The look/post-processing renderer is now its own lazy chunk (14.4 kB raw)
  that loads only when a look preset is active (#25). A manualChunks split
  of three-core was tried and reverted: it made the bundler modulepreload
  the race chunks on Home (initial JS 360 KiB), which is worse.
- Home entry is 377 kB raw; the big shared pieces are the game schemas
  (91 kB) and primitives (41 kB). Settings is already a lazy chunk and is
  not preloaded on Home. Lighthouse/TBT on the live site needs a browser
  run against production — not claimed here.

## Offline cache (#33)

- Install precaches only the core shell: `/`, entry JS/CSS, shared chunks,
  manifest, icons, `robots.txt` and `sitemap.xml` (20 files on the
  2026-12-15 build). Lazy chunks are runtime-cached on first
  use with a 120-entry cap; old builds are deleted on activate.
- Total built client is ~1.8 MB; first visit no longer downloads all of it.

## Adaptive quality, frame cap, battery (#29, #31, #88)

- Resolution scale steps 1.0 → 0.6 under sustained slow frames, back up
  only after sustained headroom, with hysteresis and cool-downs so it
  cannot flap. The settled scale is remembered per device.
- Settings: frame cap Auto/30/45/60/uncapped and a battery-saver preset
  (30 fps + softer resolution). Rendering and audio already pause while
  the tab is hidden and resume cleanly.
- Mobile Auto seeds balanced/45 fps, or low/30 fps on small weak phones.
  Frame-time targets on real devices are Humza's to confirm (#88).

## Race preload (#32)

The race chunk warms at idle time in practice setup, the room lobby and
driving school — not on Home, and not on data-saver connections.

## Allocations, instancing, leaks (#27, #28, #30)

Audit findings, verified in code:

- VFX particles/skids run through a pooled budget (`createKartVfxPool`);
  scenery and item boxes use `InstancedMesh` in `circuit.ts` and
  `track-dressing.ts`, with frustum culling from three.js defaults.
- `circuit.dispose()` disposes VFX, rig, geometries, materials, textures
  and instances; driver-rig, look-environment and look-renderer each have
  dispose paths; KartCanvas removes its visibility listener and renderer.
- A 60-second heap/GC timeline and a 20-race leak run need a real browser
  trace; the dispose paths above are the automated-checkable part and are
  covered by the existing circuit/driver-rig tests. Not claimed as measured.

## Network and room budget (#97)

`node scripts/measure-network.mjs` (deterministic, real rulebook):

| Field             | Race frame | Egress at 10 Hz | Sim tick |
| ----------------- | ---------- | --------------- | -------- |
| 2 humans + 6 CPUs | 6,553 B    | 128 KiB/s       | 1.64 ms  |
| 4 humans + 4 CPUs | 6,071 B    | 237 KiB/s       | 1.42 ms  |
| 8 humans          | 5,661 B    | 442 KiB/s       | 1.01 ms  |

Targets: tick well under the 100 ms alarm budget (met, ~60× headroom);
egress is the number to watch on mobile data — quantisation/delta work is
#98. Per-tick CPU inside workerd specifically needs a deployed-room
measurement; the Node numbers above are the same code path.
