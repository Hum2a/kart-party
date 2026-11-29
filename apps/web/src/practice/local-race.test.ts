import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLocalRace, practicePlayerId, type PracticeSetup } from "./local-race";
import { readGhost } from "./records";
import { kartCpuInput } from "@kart-party/game";

const setup: PracticeSetup = {
  name: "Ada",
  driver: "racer",
  trackId: "parkside-v1",
  laps: 1,
  cpu: 2,
  cpuLevel: "normal",
  items: "all",
  speedClass: "100",
  paint: "lagoon",
};

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "Date",
      "performance",
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
    ],
  });
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

it("counts down on the grid, then runs the shared race on this device", () => {
  const { result } = renderHook(() => useLocalRace(setup, 1));
  expect(result.current.stage.phase).toBe("grid");
  expect(result.current.race.selfPlayerId).toBe(practicePlayerId);
  expect(result.current.race.timingMode).toBeUndefined();
  act(() => vi.advanceTimersByTime(3_000));
  expect(result.current.stage.phase).toBe("racing");
  const raceId = result.current.race.raceId;
  act(() => {
    result.current.onInput({
      raceId,
      sequence: 1,
      steer: 0,
      gas: true,
      brake: false,
      drift: false,
    });
    vi.advanceTimersByTime(2_000);
  });
  expect(result.current.race.elapsedMs).toBeGreaterThanOrEqual(1_800);
  const self = result.current.race.participants.find(
    (d) => d.playerId === practicePlayerId,
  )!;
  expect(self.speed).toBeGreaterThan(0);
});

it("stops the race clock while paused", () => {
  const { result } = renderHook(() => useLocalRace(setup, 2));
  act(() => vi.advanceTimersByTime(3_000));
  act(() => vi.advanceTimersByTime(1_000));
  const before = result.current.race.elapsedMs;
  expect(before).toBeGreaterThanOrEqual(900);
  act(() => result.current.pause(true));
  act(() => vi.advanceTimersByTime(10_000));
  expect(result.current.race.elapsedMs).toBe(before);
  act(() => result.current.pause(false));
  act(() => vi.advanceTimersByTime(1_000));
  expect(result.current.race.elapsedMs).toBeLessThan(before + 1_500);
  expect(result.current.race.elapsedMs).toBeGreaterThan(before);
});

it("freezes the remaining countdown when paused before GO", () => {
  const { result } = renderHook(() => useLocalRace(setup, 2));
  act(() => vi.advanceTimersByTime(1_000));
  act(() => result.current.pause(true));
  act(() => vi.advanceTimersByTime(30_000));
  expect(result.current.stage.phase).toBe("grid");
  expect(result.current.recover(result.current.race.raceId).ok).toBe(false);
  act(() => result.current.pause(false));
  act(() => vi.advanceTimersByTime(1_999));
  expect(result.current.stage.phase).toBe("grid");
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.stage.phase).toBe("racing");
  expect(result.current.race.elapsedMs).toBe(0);
});

function drive(result: { current: ReturnType<typeof useLocalRace> }, skill = 0.85) {
  for (
    let sequence = 1;
    sequence <= 800 && result.current.stage.phase !== "done";
    sequence++
  ) {
    const { race, onInput } = result.current;
    const self = race.participants.find(
      (driver) => driver.playerId === practicePlayerId,
    )!;
    act(() => {
      onInput({
        raceId: race.raceId,
        sequence,
        ...kartCpuInput(self, race.trackId, skill, race.elapsedMs, 0),
      });
      vi.advanceTimersByTime(100);
    });
  }
}

it("settles results and records a personal best when the racer finishes", () => {
  const { result } = renderHook(() =>
    useLocalRace({ ...setup, cpu: 0, items: "off" }, 3),
  );
  act(() => vi.advanceTimersByTime(3_000));
  expect(
    result.current.onFinish({
      raceId: result.current.race.raceId,
      elapsedMs: 10,
      lapsMs: [10],
    }).ok,
  ).toBe(false);
  drive(result);
  expect(result.current.stage.phase).toBe("done");
  expect(result.current.outcome?.results[0]).toMatchObject({
    playerId: practicePlayerId,
    timeMs: expect.any(Number),
    place: 1,
  });
  expect(result.current.outcome?.improved).toBe(true);
});

it("saves a ghost from an improved time trial and races against it next time", () => {
  const trial = { ...setup, cpu: 0, items: "off" as const, mode: "timeTrial" as const };
  const first = renderHook(() => useLocalRace(trial, 4));
  act(() => vi.advanceTimersByTime(3_000));
  drive(first.result);
  expect(first.result.current.outcome).toMatchObject({
    improved: true,
    ghostSaved: true,
  });
  const ghost = readGhost(trial)!;
  expect(ghost.timeMs).toBe(first.result.current.outcome?.results[0]?.timeMs);
  expect(ghost.poses.length).toBeGreaterThan(30);
  first.unmount();

  const second = renderHook(() => useLocalRace(trial, 5));
  expect(second.result.current.ghost?.timeMs).toBe(ghost.timeMs);
  act(() => vi.advanceTimersByTime(3_000));
  act(() => vi.advanceTimersByTime(1_000));
  const nearby = second.result.current.race.nearby ?? [];
  expect(nearby.map((d) => d.playerId)).toContain("ghost-best");
  // A slower finish keeps the old ghost and best.
  drive(second.result, 0.72);
  expect(second.result.current.outcome).toMatchObject({
    improved: false,
    ghostSaved: false,
  });
  expect(second.result.current.split).toEqual({
    lap: 1,
    gapMs: second.result.current.outcome!.results[0]!.timeMs! - ghost.timeMs,
  });
  expect(readGhost(trial)!.timeMs).toBe(ghost.timeMs);
});

it("never shows a ghost when CPU racers are on the grid", () => {
  const { result } = renderHook(() => useLocalRace(setup, 6));
  expect(result.current.ghost).toBeUndefined();
});
