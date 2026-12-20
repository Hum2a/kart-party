import { describe, expect, it } from "vitest";
import {
  RaceSession,
  kartCpuLevels,
  kartSpeedClasses,
  kartTrackIds,
  kartTrackName,
  raceResults,
} from "../src/index.ts";

describe("CPU sweep across every track, class and difficulty", () => {
  for (const trackId of kartTrackIds) {
    it(`CPUs finish ${kartTrackName(trackId)} at 50, 100 and 150cc on easy, normal and hard`, () => {
      for (const speedClass of kartSpeedClasses) {
        for (const cpuLevel of kartCpuLevels) {
          const label = `${trackId} ${speedClass}cc ${cpuLevel}`;
          const session = RaceSession.create({
            raceId: `sweep-${trackId}-${speedClass}-${cpuLevel}`,
            players: [],
            trackId,
            laps: 1,
            cpu: 2,
            cpuLevel,
            speedClass,
            items: "off",
          });
          expect(session.race.trackId).toBe(trackId);
          expect(session.race.drivers).toHaveLength(2);
          expect(session.race.drivers.every((driver) => driver.cpu)).toBe(true);

          let elapsed = 0;
          for (; elapsed <= 180_000 && !session.race.ended; elapsed += 100) {
            session.tick(elapsed);
          }

          expect(session.race.ended, `${label}: race should end`).toBe(true);
          expect(session.race.endReason, `${label}: finish reason`).toBe(
            "all-finished",
          );
          for (const driver of session.race.drivers) {
            expect(driver.status, `${label}: ${driver.playerId} should finish`).toBe(
              "FINISHED",
            );
            expect(driver.progress, `${label}: ${driver.playerId} progress`).toBe(1);
            expect(
              driver.dnfReason,
              `${label}: ${driver.playerId} DNF reason`,
            ).toBeUndefined();
            expect(
              driver.lapTimeMs,
              `${label}: ${driver.playerId} finish time`,
            ).toEqual(expect.any(Number));
            expect(driver.lapTimeMs!).toBeGreaterThan(0);
            expect(driver.lapTimeMs!).toBeLessThanOrEqual(session.race.timeLimitMs!);
          }

          const results = raceResults(session.race);
          expect(results).toHaveLength(2);
          expect(results.every((row) => row.cpu && row.timeMs !== null)).toBe(true);
          expect(results.every((row) => row.timeMs! > 0)).toBe(true);
          expect(results.map((row) => row.place)).toEqual([1, 2]);
        }
      }
    }, 30_000);
  }
});
