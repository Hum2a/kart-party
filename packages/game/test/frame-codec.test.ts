import { describe, expect, it } from "vitest";
import {
  applyFrameDelta,
  connectionQuality,
  deltaFrame,
  interpolationBufferMs,
} from "../src/index.ts";

describe("frame codec", () => {
  it("delta frames only carry changed poses and round-trip", () => {
    const before = [
      { playerId: "p-a", x: 1.001, z: 2, heading: 0.5, speed: 10 },
      { playerId: "p-b", x: 3, z: 4, heading: 1, speed: 12 },
    ];
    const after = [
      { playerId: "p-a", x: 1.002, z: 2, heading: 0.5, speed: 10 },
      { playerId: "p-c", x: 5, z: 6, heading: 2, speed: 9 },
    ];
    const delta = deltaFrame(before, after);
    expect(delta.changed.map((pose) => pose[0])).toEqual(["p-c"]);
    expect(delta.removed).toEqual(["p-b"]);
    const applied = applyFrameDelta(before, delta);
    expect(applied.map((pose) => pose.playerId).sort()).toEqual(["p-a", "p-c"]);
  });

  it("buffer and quality scale with round trip", () => {
    expect(interpolationBufferMs(undefined)).toBe(120);
    expect(interpolationBufferMs(Number.NaN)).toBe(120);
    expect(interpolationBufferMs(40)).toBe(80);
    expect(interpolationBufferMs(900)).toBe(260);
    expect(connectionQuality(30)).toBe("great");
    expect(connectionQuality(90)).toBe("good");
    expect(connectionQuality(150)).toBe("patchy");
    expect(connectionQuality(400)).toBe("poor");
    expect(connectionQuality(undefined)).toBe("unknown");
    expect(connectionQuality(Number.NaN)).toBe("unknown");
  });
});
