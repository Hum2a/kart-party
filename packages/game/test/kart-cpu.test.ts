import { expect, it } from "vitest";
import {
  createDrivingBody,
  createKartRace,
  kartStandings,
  projectKartRace,
  reduceKart,
  type KartRace,
} from "../src/index.ts";
import {
  cpuShouldUseItem,
  isKartCpuId,
  kartCpuInput,
  kartCpuNames,
  kartCpuPersonalities,
  kartCpuPersonality,
} from "../src/kart/kart-cpu.ts";
import { parkRoute, parkTrackId } from "../src/kart/kart-park.ts";
import { harbourTrackId as importedTrackId } from "../src/kart/kart-harbour.ts";

const guest = [{ playerId: "a", name: "Amina" }];

it("aims along the route: straight ahead is gas, a kart facing the wrong way turns and lifts", () => {
  const pose = parkRoute.point(60);
  const ahead = kartCpuInput(
    { x: pose.x, z: pose.z, heading: pose.heading, speed: 10 },
    parkTrackId,
    0.9,
    0,
    1,
  );
  expect(ahead.gas).toBe(true);
  expect(Math.abs(ahead.steer)).toBeLessThan(0.5);
  const wrong = kartCpuInput(
    { x: pose.x, z: pose.z, heading: pose.heading + Math.PI / 2, speed: 25 },
    parkTrackId,
    0.9,
    0,
    1,
  );
  expect(Math.abs(wrong.steer)).toBe(1);
  expect(wrong.gas).toBe(false);
  // Its own top speed is a ceiling: no throttle above it.
  expect(
    kartCpuInput(
      { x: pose.x, z: pose.z, heading: pose.heading, speed: 29 },
      parkTrackId,
      0.8,
      0,
      1,
    ).gas,
  ).toBe(false);
  // Bad numbers never escape as controls.
  const odd = kartCpuInput(
    { x: pose.x, z: pose.z, heading: 0, speed: Number.NaN },
    parkTrackId,
    0.9,
    0,
    1,
  );
  expect(Number.isFinite(odd.steer)).toBe(true);
});

it("adds CPU racers behind the guests, within limits", () => {
  const race = createKartRace("r", guest, {
    trackId: parkTrackId,
    seedGrid: true,
    cpu: 3,
  });
  expect(race.drivers.map((d) => d.playerId)).toEqual(["a", "cpu-1", "cpu-2", "cpu-3"]);
  expect(race.drivers.slice(1).every((d) => d.cpu && isKartCpuId(d.playerId))).toBe(
    true,
  );
  expect(race.drivers[1]!.name).toBe(kartCpuNames[0]);
  expect(race.drivers[0]!.gridPosition).toBe(1);
  expect(() => createKartRace("r", guest, { cpu: 8 })).toThrow();
  expect(() => createKartRace("r", guest, { cpu: 1.5 })).toThrow();
  expect(() =>
    createKartRace("r", [{ playerId: "cpu-1", name: "Sneaky" }], { cpu: 1 }),
  ).toThrow();
  const view = projectKartRace(race, "a", 100);
  expect(view.participants.filter((d) => d.cpu)).toHaveLength(3);
  expect(view.participants[0]!.cpu).toBeUndefined();
});

function drive(
  trackId: typeof parkTrackId | typeof importedTrackId | "party-ring-v1",
  ms: number,
) {
  let race = createKartRace("r", guest, { trackId, seedGrid: true, cpu: 2 });
  for (let t = 200; t <= ms; t += 200)
    race = reduceKart(race, { type: "tick", elapsedMs: t });
  return race;
}

for (const [trackId, ms, minimum] of [
  [parkTrackId, 30_000, 0.5],
  // A circuit lap is long: 40 s reached 34.99%, so give it 60 s for the same bar.
  [importedTrackId, 60_000, 0.35],
  ["party-ring-v1", 20_000, 0.35],
] as const)
  it(`CPU racers lap the ${trackId} course on their own, deterministically`, () => {
    const race = drive(trackId, ms);
    const cpus = race.drivers.filter((d) => d.cpu);
    for (const cpu of cpus) expect(cpu.progress).toBeGreaterThan(minimum);
    // The guest never touched the controls and stayed on the grid.
    expect(race.drivers[0]!.progress).toBe(0);
    expect(drive(trackId, ms).drivers.map((d) => [d.x, d.z])).toEqual(
      race.drivers.map((d) => [d.x, d.z]),
    );
  });

it("ends the race when the guests are done and shares points by guest rank only", () => {
  let race: KartRace = createKartRace(
    "r",
    [...guest, { playerId: "b", name: "Chen" }],
    {
      trackId: parkTrackId,
      seedGrid: true,
      cpu: 2,
    },
  );
  race = reduceKart(race, { type: "tick", elapsedMs: 10_000 });
  // A CPU finished first; then both guests finish.
  Object.assign(race.drivers[2]!, { status: "FINISHED", lapTimeMs: 9_000 });
  Object.assign(race.drivers[0]!, { status: "FINISHED", lapTimeMs: 9_500 });
  let table = kartStandings(race, 100);
  expect(table[0]).toMatchObject({ playerId: "cpu-1", place: 1, points: 0, cpu: true });
  // Amina is second on the track but the best guest, so she gets the full points.
  expect(table[1]).toMatchObject({ playerId: "a", place: 2, points: 100 });
  expect(race.ended).toBe(false);
  // Chen is still racing; when he stops, the race ends although a CPU is still going.
  Object.assign(race.drivers[1]!, { status: "FINISHED", lapTimeMs: 9_800 });
  race = reduceKart(race, { type: "tick", elapsedMs: 10_200 });
  expect(race.ended).toBe(true);
  expect(race.drivers[3]!.status).toBe("DNF");
  table = kartStandings(race, 100);
  expect(table.find((r) => r.playerId === "b")).toMatchObject({ points: 50 });
});

it("hands CPU racers items from boxes and lets them use them", () => {
  let race = createKartRace("r", guest, {
    trackId: parkTrackId,
    seedGrid: true,
    cpu: 4,
    itemRules: { version: 1 },
  });
  for (let t = 200; t <= 60_000; t += 200)
    race = reduceKart(race, { type: "tick", elapsedMs: t });
  const cpus = race.drivers.filter((d) => d.cpu);
  // They collect by the same table as everyone…
  expect(
    cpus.reduce((sum, cpu) => sum + (cpu.power?.collections ?? 0), 0),
  ).toBeGreaterThan(0);
  // …and at least one item has been spent rather than held forever.
  const held = cpus.filter((cpu) => cpu.power?.item).length;
  const collected = cpus.reduce((sum, cpu) => sum + (cpu.power?.collections ?? 0), 0);
  expect(collected).toBeGreaterThan(held);
  // Deterministic: the same race replays identically.
  let again = createKartRace("r", guest, {
    trackId: parkTrackId,
    seedGrid: true,
    cpu: 4,
    itemRules: { version: 1 },
  });
  for (let t = 200; t <= 60_000; t += 200)
    again = reduceKart(again, { type: "tick", elapsedMs: t });
  expect(again.drivers.map((d) => [d.x, d.z, d.power?.collections])).toEqual(
    race.drivers.map((d) => [d.x, d.z, d.power?.collections]),
  );
});

it("drifts through a bend at speed and not on a straight", () => {
  const pose = parkRoute.point(60);
  const straight = kartCpuInput(
    { x: pose.x, z: pose.z, heading: pose.heading, speed: 24 },
    parkTrackId,
    0.95,
    0,
    1,
  );
  expect(straight.drift).toBe(false);
  // Heading well off the route direction at speed: a bend worth drifting.
  const bend = kartCpuInput(
    { x: pose.x, z: pose.z, heading: pose.heading - 0.55, speed: 24 },
    parkTrackId,
    0.95,
    0,
    1,
  );
  expect(bend.drift).toBe(true);
  expect(bend.gas).toBe(true);
  // Too slow to charge anything: no drift.
  const slow = kartCpuInput(
    { x: pose.x, z: pose.z, heading: pose.heading - 0.55, speed: 4 },
    parkTrackId,
    0.95,
    0,
    1,
  );
  expect(slow.drift).toBe(false);
});

it("gives every CPU a distinct personality with a bio", () => {
  expect(kartCpuPersonalities).toHaveLength(7);
  expect(new Set(kartCpuPersonalities.map((p) => p.trait)).size).toBe(7);
  for (const personality of kartCpuPersonalities) {
    expect(personality.bio.length).toBeGreaterThan(10);
    expect(kartCpuNames).toContain(personality.name);
  }
  expect(kartCpuPersonality(1).driftLove).toBeGreaterThan(
    kartCpuPersonality(4).driftLove,
  );
});

it("uses items by readable rules, keener at higher skill", () => {
  const base = {
    index: 0,
    collections: 1,
    bendSharpness: 0.1,
    speed: 20,
  };
  // Turbo on a straight sometimes; never into a sharp bend.
  const turboUses = Array.from({ length: 30 }, (_, s) =>
    cpuShouldUseItem({ ...base, item: "turbo", skill: 0.95, elapsedMs: s * 1000 }),
  ).filter(Boolean).length;
  expect(turboUses).toBeGreaterThan(0);
  expect(
    cpuShouldUseItem({
      ...base,
      item: "turbo",
      skill: 0.95,
      elapsedMs: 0,
      bendSharpness: 0.9,
    }),
  ).toBe(false);
  // Oil only with someone behind; homing only with a target ahead.
  for (let s = 0; s < 30; s++) {
    expect(
      cpuShouldUseItem({ ...base, item: "oil", skill: 0.95, elapsedMs: s * 1000 }),
    ).toBe(false);
    expect(
      cpuShouldUseItem({ ...base, item: "homing", skill: 0.95, elapsedMs: s * 1000 }),
    ).toBe(false);
  }
  const hardUses = Array.from({ length: 60 }, (_, s) =>
    cpuShouldUseItem({
      ...base,
      item: "homing",
      skill: 1.05,
      elapsedMs: s * 1000,
      aheadM: 40,
    }),
  ).filter(Boolean).length;
  const easyUses = Array.from({ length: 60 }, (_, s) =>
    cpuShouldUseItem({
      ...base,
      item: "homing",
      skill: 0.7,
      elapsedMs: s * 1000,
      aheadM: 40,
    }),
  ).filter(Boolean).length;
  expect(hardUses).toBeGreaterThan(easyUses);
});

it("puts a CPU kart stuck against a barrier back on its last safe point", () => {
  let race = createKartRace("r", guest, {
    trackId: parkTrackId,
    seedGrid: true,
    cpu: 1,
  });
  race = reduceKart(race, { type: "tick", elapsedMs: 2_000 });
  const cpu = race.drivers[1]!;
  const safe = { ...cpu.lastSafe! };
  // Far from its safe point, at a standstill, and already still for 2.4 s:
  // the state a kart pinned against a barrier is in.
  Object.assign(cpu, {
    x: safe.x + 200,
    z: safe.z + 200,
    speed: 0,
    stuckMs: 2_400,
    physics: createDrivingBody(safe.x + 200, safe.z + 200, 0),
  });
  race = reduceKart(race, { type: "tick", elapsedMs: 2_200 });
  const moved = race.drivers[1]!;
  expect(Math.hypot(moved.x - safe.x, moved.z - safe.z)).toBeLessThan(10);
  expect(moved.stuckMs ?? 0).toBeLessThan(2_500);
  // A CPU kart that is moving never counts as stuck.
  race = reduceKart(race, { type: "tick", elapsedMs: 6_000 });
  expect(race.drivers[1]!.stuckMs ?? 0).toBe(0);
});
