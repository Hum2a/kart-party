import { describe, expect, it } from "vitest";
import {
  commandRateLimit,
  draftRateLimit,
  emoteRateLimit,
  takeToken,
  telemetryRateLimit,
  timeRateLimit,
} from "../src/index.ts";

describe("rate limits", () => {
  it("allows a burst, then holds the sender until tokens refill", () => {
    const limit = { capacity: 2, refillPerSecond: 1 };
    let bucket = takeToken(undefined, limit, 1_000);
    expect(bucket).toEqual({ allowed: true, bucket: { tokens: 1, at: 1_000 } });
    bucket = takeToken(bucket.bucket, limit, 1_000);
    expect(bucket.allowed).toBe(true);
    expect(bucket.bucket.tokens).toBe(0);
    const held = takeToken(bucket.bucket, limit, 1_500);
    expect(held.allowed).toBe(false);
    expect(held.bucket.tokens).toBeCloseTo(0.5);
    const again = takeToken(held.bucket, limit, 2_000);
    expect(again.allowed).toBe(true);
    expect(again.bucket.tokens).toBeCloseTo(0);
  });

  it("does not grant tokens when the clock moves backwards, and caps a long pause", () => {
    const limit = { capacity: 3, refillPerSecond: 10 };
    const spent = takeToken(undefined, limit, 5_000);
    const rewound = takeToken(spent.bucket, limit, 4_000);
    expect(rewound.allowed).toBe(true);
    expect(rewound.bucket.tokens).toBeCloseTo(1);
    const rested = takeToken({ tokens: 0, at: 0 }, limit, 60_000);
    expect(rested.allowed).toBe(true);
    expect(rested.bucket.tokens).toBe(limit.capacity - 1);
  });

  it("publishes the party limits for commands, drafts, emotes, clock and telemetry", () => {
    expect(commandRateLimit).toEqual({ capacity: 30, refillPerSecond: 3 });
    expect(draftRateLimit.refillPerSecond).toBeGreaterThan(
      commandRateLimit.refillPerSecond,
    );
    expect(emoteRateLimit).toEqual({ capacity: 4, refillPerSecond: 0.5 });
    expect(timeRateLimit.refillPerSecond).toBeLessThan(1);
    expect(telemetryRateLimit.capacity).toBeGreaterThan(timeRateLimit.capacity);
  });
});
