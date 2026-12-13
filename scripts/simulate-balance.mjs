/**
 * Seeded balance simulation (#38, #39, #45, #46).
 *
 * Runs full CPU fields through the real RaceSession rulebook (createKartRace +
 * reduceKart ticks, the same code the room runs) and reports measured numbers:
 * finish gaps, position changes, item collections/hits and per-track lap
 * times. Everything is deterministic — the same command prints the same
 * numbers — so tuning changes can be judged before/after.
 *
 * Usage: node scripts/simulate-balance.mjs [--quick]
 */
import {
  createKartRace,
  kartTrackCatalogue,
  reduceKart,
} from "../packages/game/src/index.ts";

const quick = process.argv.includes("--quick");
const guest = [{ playerId: "sim-guest", name: "Sim Guest" }];

function simulate({
  trackId,
  cpuLevel = "normal",
  speedClass = "100",
  laps = 1,
  cpu = 7,
}) {
  let race = createKartRace("sim", guest, {
    trackId,
    seedGrid: true,
    cpu,
    cpuLevel,
    speedClass,
    laps,
    itemRules: {
      version: 2,
      allowed: ["turbo", "shield", "oil", "tennis", "bomb", "homing", "treat"],
      luck: "position",
    },
    timeLimitMs: 9 * 60 * 1000,
  });
  let positionChanges = 0;
  let lastOrder = race.drivers.map((d) => d.playerId).join(",");
  const firstCornerContacts = { recoveries: 0 };
  for (let t = 200; t <= 9 * 60 * 1000 && !race.ended; t += 200) {
    race = reduceKart(race, { type: "tick", elapsedMs: t });
    const order = [...race.drivers]
      .sort((a, b) => b.progress - a.progress)
      .map((d) => d.playerId)
      .join(",");
    if (order !== lastOrder) {
      positionChanges++;
      lastOrder = order;
    }
    if (t === 10_000)
      firstCornerContacts.recoveries = race.drivers.reduce(
        (sum, d) => sum + (d.lap?.recoveries ?? 0),
        0,
      );
    // The guest never drives; end once every CPU has finished or stalled out.
    if (race.drivers.filter((d) => d.cpu).every((d) => d.status !== "RACING")) break;
  }
  const cpus = race.drivers.filter((d) => d.cpu);
  const finished = cpus
    .filter((d) => d.lapTimeMs)
    .sort((a, b) => a.lapTimeMs - b.lapTimeMs);
  return {
    trackId,
    cpuLevel,
    speedClass,
    laps,
    finished: finished.length,
    of: cpus.length,
    winnerMs: finished[0]?.lapTimeMs ?? null,
    secondGapMs:
      finished.length > 1 ? finished[1].lapTimeMs - finished[0].lapTimeMs : null,
    lastGapMs:
      finished.length > 1 ? finished.at(-1).lapTimeMs - finished[0].lapTimeMs : null,
    positionChanges,
    itemCollections: cpus.reduce((s, d) => s + (d.power?.collections ?? 0), 0),
    itemHitsTaken: cpus.reduce((s, d) => s + (d.power?.hits.length ?? 0), 0),
    firstCornerRecoveries: firstCornerContacts.recoveries,
    bestLapMs: Math.min(
      ...cpus.flatMap((d) => d.lapTimes ?? []).filter((ms) => ms > 0),
      Infinity,
    ),
  };
}

const rows = [];
for (const track of kartTrackCatalogue) {
  for (const cpuLevel of quick ? ["normal"] : ["easy", "normal", "hard"]) {
    rows.push(simulate({ trackId: track.id, cpuLevel }));
  }
}
console.log(
  "track | level | finished | winner | gap 1-2 | gap 1-last | pos changes | items | hits | 1st-corner recoveries",
);
for (const row of rows) {
  const name =
    kartTrackCatalogue.find((t) => t.id === row.trackId)?.name ?? row.trackId;
  const secs = (ms) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)}s`);
  console.log(
    `${name} | ${row.cpuLevel} | ${row.finished}/${row.of} | ${secs(row.winnerMs)} | ${secs(row.secondGapMs)} | ${secs(row.lastGapMs)} | ${row.positionChanges} | ${row.itemCollections} | ${row.itemHitsTaken} | ${row.firstCornerRecoveries}`,
  );
}

if (!quick) {
  console.log("\nClean-lap targets (best CPU lap, 1 lap, normal):");
  for (const track of kartTrackCatalogue) {
    const cells = ["50", "100", "150"].map((speedClass) => {
      const row = simulate({ trackId: track.id, speedClass });
      return `${speedClass}cc ${(row.bestLapMs / 1000).toFixed(1)}s`;
    });
    console.log(`${track.name} (${track.difficulty}): ${cells.join(" · ")}`);
  }
}
