import { describe, expect, it } from "vitest";
import {
  createDrivingBody,
  createKartPowers,
  kartItemNames,
  kartItemSchema,
  kartItemWeight,
  soloDriving,
  stepCourse,
  useKartPower,
} from "../src/index.ts";

describe("new items and ramp tricks", () => {
  it("magnet and gust are original items with position weights", () => {
    expect(kartItemSchema.options).toContain("magnet");
    expect(kartItemSchema.options).toContain("gust");
    expect(kartItemNames.magnet).toBe("Magnet");
    expect(kartItemWeight("gust", 0)).toBeGreaterThan(kartItemWeight("gust", 1));
  });

  it("magnet widens collection and gust clears a slow", () => {
    const magnet = useKartPower(
      { ...createKartPowers(), item: "magnet" },
      "p-a",
      { x: 0, z: 0, heading: 0 },
      1000,
    )!;
    expect(magnet.powers.magnetUntil).toBe(7000);
    const gust = useKartPower(
      { ...createKartPowers(), item: "gust", slowedUntil: 9000 },
      "p-a",
      { x: 0, z: 0, heading: 0 },
      1000,
    )!;
    expect(gust.powers.slowedUntil).toBe(0);
  });

  it("a trick pressed in the air pays a boost on a clean landing", () => {
    let body: ReturnType<typeof createDrivingBody> = {
      ...createDrivingBody(0, 0, 0),
      vx: 20,
      height: 1,
      verticalSpeed: -8,
    };
    const input = { steer: 0, gas: true, brake: false, drift: true };
    for (let i = 0; i < 40 && (body.height ?? 0) > 0; i++)
      body = stepCourse(body, body, input, 20, [], soloDriving.radius);
    expect(body.height).toBe(0);
    expect(body.boostMs).toBeGreaterThanOrEqual(700);
    expect(body.trick).toBe(false);
  });
});
