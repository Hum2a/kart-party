import { describe, expect, it } from "vitest";
import {
  RaceSession,
  kartCpuInput,
  kartTrackIds,
  type KartInput,
  type RaceSetup,
} from "../src/index.ts";

const players = [
  { playerId: "p-aaaaaaaa", name: "Ada" },
  { playerId: "p-bbbbbbbb", name: "Bo" },
] as const;

type RecordedInput = {
  playerId: string;
  elapsed: number;
  input: KartInput;
};

type RecordedItem = {
  playerId: string;
  elapsed: number;
  result: ReturnType<RaceSession["useItem"]>;
};

type RunRecording = {
  setup: RaceSetup;
  inputs: RecordedInput[];
  items: RecordedItem[];
  checkpoints: string[];
  final: string;
};

function recordScriptedRun(setup: RaceSetup): RunRecording {
  const session = RaceSession.create(setup);
  const inputs: RecordedInput[] = [];
  const items: RecordedItem[] = [];
  const checkpoints: string[] = [];
  for (let elapsed = 0; elapsed <= 90_000 && !session.race.ended; elapsed += 100) {
    const sequence = elapsed / 100 + 1;
    for (const player of setup.players) {
      const driver = session.race.drivers.find(
        (row) => row.playerId === player.playerId,
      );
      if (!driver || driver.status !== "RACING") continue;
      const controls = kartCpuInput(driver, setup.trackId, 0.95, elapsed, 0);
      // Every 97 ticks ease off and brake, so replays cover more than full throttle.
      const brake = sequence % 97 === 0;
      const input: KartInput = {
        raceId: setup.raceId,
        sequence,
        steer: controls.steer,
        gas: !brake && controls.gas,
        brake,
        drift: controls.drift,
      };
      if (session.input(player.playerId, input, elapsed)) {
        inputs.push({ playerId: player.playerId, elapsed, input });
      }
    }
    session.tick(elapsed);
    if (elapsed % 2_000 === 0 && setup.players.length > 0) {
      const playerId = setup.players[0]!.playerId;
      const result = session.useItem(playerId, setup.raceId, elapsed);
      items.push({ playerId, elapsed, result });
    }
    if (elapsed % 10_000 === 0) checkpoints.push(JSON.stringify(session.race));
  }
  return { setup, inputs, items, checkpoints, final: JSON.stringify(session.race) };
}

function replayScriptedRun(recording: RunRecording): {
  checkpoints: string[];
  final: string;
} {
  const session = RaceSession.create(recording.setup);
  const inputsAt = new Map<number, RecordedInput[]>();
  for (const event of recording.inputs) {
    const list = inputsAt.get(event.elapsed) ?? [];
    list.push(event);
    inputsAt.set(event.elapsed, list);
  }
  const itemsAt = new Map<number, RecordedItem[]>();
  for (const event of recording.items) {
    const list = itemsAt.get(event.elapsed) ?? [];
    list.push(event);
    itemsAt.set(event.elapsed, list);
  }
  const checkpoints: string[] = [];
  for (let elapsed = 0; elapsed <= 90_000 && !session.race.ended; elapsed += 100) {
    for (const event of inputsAt.get(elapsed) ?? []) {
      expect(
        session.input(event.playerId, event.input, event.elapsed),
        `input for ${event.playerId} at ${event.elapsed}ms should be accepted`,
      ).toBe(true);
    }
    session.tick(elapsed);
    for (const event of itemsAt.get(elapsed) ?? []) {
      expect(
        session.useItem(event.playerId, recording.setup.raceId, event.elapsed),
        `item use for ${event.playerId} at ${event.elapsed}ms should match the recording`,
      ).toEqual(event.result);
    }
    if (elapsed % 10_000 === 0) checkpoints.push(JSON.stringify(session.race));
  }
  return { checkpoints, final: JSON.stringify(session.race) };
}

const scenarios: { name: string; setup: RaceSetup }[] = [
  {
    name: "Harbour Hairpins, 150cc, all items, two humans and two CPUs",
    setup: {
      raceId: "determinism-harbour",
      players: [...players],
      trackId: kartTrackIds[2]!,
      laps: 1,
      cpu: 2,
      cpuLevel: "normal",
      speedClass: "150",
      items: "all",
    },
  },
  {
    name: "Parkside, 50cc, classic items, two humans and two CPUs",
    setup: {
      raceId: "determinism-parkside",
      players: [...players],
      trackId: kartTrackIds[1]!,
      laps: 1,
      cpu: 2,
      cpuLevel: "hard",
      speedClass: "50",
      items: "classic",
    },
  },
];

describe("race determinism", () => {
  for (const scenario of scenarios) {
    it(`replays identical results from the same seed, inputs, items and ticks: ${scenario.name}`, () => {
      const first = recordScriptedRun(scenario.setup);
      const repeated = recordScriptedRun(scenario.setup);
      const replayed = replayScriptedRun(first);

      // Running the scripted race twice from scratch produces the exact same states.
      expect(JSON.parse(repeated.final)).toEqual(JSON.parse(first.final));
      // Feeding the recorded inputs, item attempts and tick times to a fresh
      // session reproduces every checkpoint and the final race object.
      expect(replayed.checkpoints).toEqual(first.checkpoints);
      expect(JSON.parse(replayed.final)).toEqual(JSON.parse(first.final));

      // Sanity: this was a real race, not an empty replay.
      const race = JSON.parse(first.final) as {
        elapsedMs: number;
        drivers: { progress: number }[];
      };
      expect(first.inputs.length).toBeGreaterThan(50);
      expect(first.items.length).toBeGreaterThan(0);
      expect(race.elapsedMs).toBeGreaterThan(5_000);
      expect(race.drivers.some((driver) => driver.progress > 0.05)).toBe(true);
    });
  }
});
