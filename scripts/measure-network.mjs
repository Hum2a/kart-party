/**
 * Network and Durable Object budget measurement (#97, #24).
 * Serialises the exact race view the room sends at 10 Hz for 2, 4 and 8
 * humans plus CPU fill, and times the simulation tick. Deterministic.
 * Usage: node scripts/measure-network.mjs
 */
import {
  createKartRace,
  projectKartRace,
  reduceKart,
} from "../packages/game/src/index.ts";

for (const humans of [2, 4, 8]) {
  const players = Array.from({ length: humans }, (_, i) => ({
    playerId: `p-${i}`,
    name: `Racer ${i}`,
  }));
  let race = createKartRace("measure", players, {
    trackId: "parkside-v1",
    seedGrid: true,
    cpu: Math.max(0, 8 - humans),
    laps: 3,
    itemRules: {
      version: 2,
      allowed: ["turbo", "shield", "oil", "tennis", "bomb", "homing", "treat"],
      luck: "position",
    },
  });
  for (let t = 200; t <= 20_000; t += 200)
    race = reduceKart(race, { type: "tick", elapsedMs: t });
  const view = projectKartRace(race, "p-0", 20_000);
  const bytes = new TextEncoder().encode(JSON.stringify(view)).length;
  const started = performance.now();
  const ticks = 500;
  for (let i = 0; i < ticks; i++)
    race = reduceKart(race, { type: "tick", elapsedMs: 20_200 + i * 100 });
  const tickMs = (performance.now() - started) / ticks;
  console.log(
    `${humans} humans + ${Math.max(0, 8 - humans)} CPUs: race frame ${bytes} B, ` +
      `${((bytes * 10 * humans) / 1024).toFixed(1)} KiB/s room egress at 10 Hz, ` +
      `sim tick ${tickMs.toFixed(2)} ms (100 ms budget)`,
  );
}
