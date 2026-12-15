import { describe, expect, it } from "vitest";
import { platformCapacityMessage } from "../src/capacity.ts";

describe("platform capacity errors", () => {
  it("turns a quota error into a short message", () => {
    expect(platformCapacityMessage(new Error("exceeded the daily request limit"))).toBe(
      "The track is full for today. Please try again tomorrow.",
    );
  });

  it("ignores ordinary failures", () => {
    expect(platformCapacityMessage(new Error("room code taken"))).toBeNull();
    expect(platformCapacityMessage("exceeded the daily request limit")).toBeNull();
  });
});
