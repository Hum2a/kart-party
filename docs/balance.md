# Balance: measured numbers

Generated with `node scripts/simulate-balance.mjs` — full 7-CPU fields through
the real rulebook (`createKartRace` + `reduceKart`), all seven items,
position-weighted item luck, one lap. Deterministic: the same command prints
the same numbers, so tuning changes are judged before/after. Measured
2026-12-13 after CPUs learned to drift, use items and take shortcuts
(#34–#37). These are CPU-vs-CPU numbers; Humza's playtest is the final judge
of feel.

## Catch-up and rubber-banding (#38)

| Track             | Level                | Winner              | Gap 1–2          | Gap 1–last          | Position changes |
| ----------------- | -------------------- | ------------------- | ---------------- | ------------------- | ---------------- |
| Party Ring        | easy / normal / hard | 31.0 / 25.8 / 23.5s | 0.1 / 0.1 / 0.5s | 10.9 / 11.5 / 11.8s | 22 / 20 / 23     |
| Parkside          | easy / normal / hard | 30.4 / 25.5 / 25.1s | 0.1 / 0.0 / 0.1s | 8.1 / 9.8 / 10.7s   | 21 / 16 / 22     |
| Harbour Hairpins  | easy / normal / hard | 42.8 / 36.0 / 33.5s | 1.2 / 0.8 / 3.2s | 12.2 / 10.2 / 8.8s  | 34 / 33 / 36     |
| Neon Blocks       | easy / normal / hard | 36.9 / 31.8 / 29.8s | 2.6 / 0.2 / 1.4s | 11.0 / 8.3 / 7.5s   | 27 / 22 / 31     |
| Summit Switchback | easy / normal / hard | 42.6 / 36.7 / 34.2s | 0.2 / 0.7 / 1.2s | 9.0 / 8.0 / 10.1s   | 32 / 34 / 27     |
| Sunset Strand     | easy / normal / hard | 52.2 / 46.0 / 40.3s | 0.0 / 1.4 / 0.2s | 12.7 / 9.7 / 9.3s   | 26 / 31 / 20     |

Reading: finishes are close (1–2 gap usually under a second), the field
strings out over ~8–12s rather than lapping anyone on a one-lap race, and
position changes are plentiful. No rubber-band constant was changed on this
evidence; the catch-up item table is doing the work. A first-timer on Easy
faces a ~31–52s lap pace, well inside the lap caps.

## Items (#39)

Per one-lap race the field collects 26–42 items and takes 0–2 recorded hits:
items are mostly boosts and defence, and homing/projectile hits are rare
between CPUs because targets move and shields absorb. Pickup weighting by
standing is in `kartItemWeight` (leaders get shield/oil, the back gets
turbo/homing). Counterplay: shield blocks one hit, the post-hit grace
(below) stops chains, oil is visible and avoidable, homing needs a target
ahead. No item was re-weighted on this evidence; the one change is the
shared post-hit grace, so no victim can be chained.

## Post-hit recovery (#40)

One shared grace period of 1,000 ms (`postHitGraceMs`) after any item hit,
and a consistent 1,600 ms slow (`postHitSlowMs`) at every engine class.
A second hit inside the grace window does nothing.

## Drift and boost (#42)

| Tier  | Charge   | Boost   |
| ----- | -------- | ------- |
| Mini  | 700 ms   | level 1 |
| Super | 1,400 ms | level 2 |
| Ultra | 2,400 ms | level 3 |

Thresholds live in `driftThresholds`; the gauge, a per-tier sound and now a
per-tier haptic mark the moment a tier is reached. Rocket start: perfect
within 600 ms of GO (Super boost), good within 1,200 ms (Mini). Steering
while drifting and charge rate are shared across keyboard, touch and
gamepad so no input type is advantaged; Humza's playtest judges the feel.

## Final lap (#43)

Music tempo steps up (×1.1), the HUD lap chip and "Final lap!" banner show,
and last place on the final lap rolls items as if a little further back
(+0.15 standing), so the tail still has a chance.

## Slipstream (#44)

Charge 800 ms in the wake (was 1,000), bonus 1,800 ms at 0.65 drag (was
1,600 ms at 0.7): worth holding, short enough not to snowball. The HUD shows
"Drafting…" then "Slipstream!" with wind lines; reduced motion stills them.

## Start grid and first corner (#45)

Full 7-CPU fields on all six tracks: zero first-corner recoveries in the
first 10 seconds on every track and level, and every CPU finished every
race. Grid spacing needs no widening on this evidence.

## Track sweep (#46)

Best CPU lap (normal, one lap) — the clean-lap target a good player chases:

| Track             | Difficulty | 50cc  | 100cc | 150cc |
| ----------------- | ---------- | ----- | ----- | ----- |
| Party Ring        | easy       | 30.8s | 25.8s | 22.5s |
| Parkside          | medium     | 30.9s | 25.5s | 23.4s |
| Harbour Hairpins  | hard       | 41.9s | 36.0s | 30.7s |
| Neon Blocks       | hard       | 37.5s | 31.8s | 26.7s |
| Summit Switchback | hard       | 43.8s | 36.7s | 33.5s |
| Sunset Strand     | easy       | 53.0s | 46.0s | 38.7s |

Sunset Strand is the longest lap but the easiest driving, which suits a
final cup race; Harbour and Summit earn their Hard ratings on lap time and
position-change counts. Difficulty ratings stand. Shortcut value: CPUs only
take gravel when boosted, and fields still finish within ~8–12s, so the
shortcut is a nudge, not a requirement.
