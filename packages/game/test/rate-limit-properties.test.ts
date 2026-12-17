import { describe, expect, it } from "vitest";
import {
  commandRateLimit,
  draftRateLimit,
  emoteRateLimit,
  takeToken,
  telemetryRateLimit,
  timeRateLimit,
  type RateBucket,
  type RateLimit,
} from "../src/index.ts";
import { intBetween, pick, seededRng } from "./property.ts";

describe("rate limiter properties", () => {
  it("matches the token-bucket model across generated random schedules", () => {
    const rng = seededRng(0x51a7);
    for (let caseIndex = 0; caseIndex < 200; caseIndex++) {
      const limit: RateLimit = {
        capacity: intBetween(rng, 1, 40),
        refillPerSecond: pick(rng, [0, 0.1, 0.25, 0.5, 1, 3, 6, 12, 25, 60]),
      };
      let bucket: RateBucket | undefined;
      let now = intBetween(rng, 0, 10_000);
      let previousTokens = limit.capacity;
      let previousAt: number | undefined;
      let allowedCount = 0;
      const steps = intBetween(rng, 5, 80);

      for (let step = 0; step < steps; step++) {
        now = Math.max(
          0,
          now + pick(rng, [-250, -50, -1, 0, 0, 1, 10, 50, 100, 250, 1000, 4000]),
        );
        const result = takeToken(bucket, limit, now);

        const available = Math.min(
          limit.capacity,
          (previousAt === undefined ? limit.capacity : previousTokens) +
            (previousAt === undefined
              ? 0
              : (Math.max(0, now - previousAt) / 1000) * limit.refillPerSecond),
        );
        const expectedAllowed = available >= 1;
        expect(result.allowed).toBe(expectedAllowed);
        expect(result.bucket.tokens).toBeCloseTo(
          expectedAllowed ? available - 1 : available,
          9,
        );
        expect(result.bucket.at).toBe(now);
        expect(Number.isFinite(result.bucket.tokens)).toBe(true);
        expect(result.bucket.tokens).toBeGreaterThanOrEqual(0);
        expect(result.bucket.tokens).toBeLessThanOrEqual(limit.capacity + 1e-9);

        // Replaying the same state and timestamp gives the same answer.
        expect(takeToken(bucket, limit, now)).toEqual(result);

        bucket = result.bucket;
        previousTokens = result.bucket.tokens;
        previousAt = now;
        if (result.allowed) allowedCount++;
      }

      expect(allowedCount).toBeLessThanOrEqual(steps);
    }
  });

  it("never exceeds capacity plus refill over a monotonic schedule", () => {
    const rng = seededRng(0x0b0b);
    for (let caseIndex = 0; caseIndex < 150; caseIndex++) {
      const limit: RateLimit = {
        capacity: intBetween(rng, 1, 35),
        refillPerSecond: pick(rng, [0, 0.2, 0.5, 1, 2, 5, 15]),
      };
      let bucket: RateBucket | undefined;
      let now = intBetween(rng, 0, 1000);
      const start = now;
      let allowed = 0;
      for (let step = 0; step < 60; step++) {
        const result = takeToken(bucket, limit, now);
        if (result.allowed) allowed++;
        expect(result.bucket.tokens).toBeGreaterThanOrEqual(0);
        expect(result.bucket.tokens).toBeLessThanOrEqual(limit.capacity);
        bucket = result.bucket;
        now += pick(rng, [0, 0, 1, 5, 10, 25, 100, 333, 1000, 3000]);
      }
      const elapsedSeconds = (now - start) / 1000;
      expect(allowed).toBeLessThanOrEqual(
        limit.capacity + limit.refillPerSecond * elapsedSeconds + 1e-6,
      );
    }
  });

  it("keeps every published party limit within its burst and refill budget and replays identically", () => {
    const rng = seededRng(0xbeef);
    const limits = [
      commandRateLimit,
      draftRateLimit,
      emoteRateLimit,
      timeRateLimit,
      telemetryRateLimit,
    ];
    for (const limit of limits) {
      // A burst at one instant allows exactly the bucket capacity.
      let bucket: RateBucket | undefined;
      for (let i = 0; i < limit.capacity; i++) {
        const result = takeToken(bucket, limit, 1000);
        expect(result.allowed).toBe(true);
        bucket = result.bucket;
      }
      const denied = takeToken(bucket, limit, 1000);
      expect(denied.allowed).toBe(false);
      expect(denied.bucket.tokens).toBe(0);

      // A long pause refills to capacity, then one request spends one token.
      const pauseMs = Math.ceil(1000 / limit.refillPerSecond) * limit.capacity + 1000;
      const paused = takeToken(denied.bucket, limit, 1000 + pauseMs);
      expect(paused.allowed).toBe(true);
      expect(paused.bucket.tokens).toBeCloseTo(limit.capacity - 1, 6);

      let now = 0;
      const timestamps = Array.from({ length: 120 }, () => {
        now += pick(rng, [0, 0, 1, 5, 10, 25, 50]);
        return now;
      });
      const replay = () => {
        let current: RateBucket | undefined;
        const outcomes: { allowed: boolean; bucket: RateBucket }[] = [];
        for (const timestamp of timestamps) {
          const result = takeToken(current, limit, timestamp);
          outcomes.push(result);
          current = result.bucket;
        }
        return outcomes;
      };
      const first = replay();
      const second = replay();
      expect(second).toEqual(first);

      const allowed = first.filter((result) => result.allowed).length;
      const elapsedSeconds = timestamps[timestamps.length - 1]! / 1000;
      expect(allowed).toBeLessThanOrEqual(
        limit.capacity + limit.refillPerSecond * elapsedSeconds + 1e-6,
      );
    }
  });
});
