import { describe, expect, it } from "vitest";
import {
  bodyProfile,
  createKartRace,
  kartBodyStats,
  mirroredTrack,
  polylineTrack,
  reduceKartTimeline,
  resolveKartBumping,
  roomSettingsSchema,
  defaultRoomSettings,
  soloDriving,
} from "../src/index.ts";

describe("kart bodies, weather, mirror, bumping, lobby rules", () => {
  it("bodies trade speed, acceleration, handling and weight", () => {
    const light = bodyProfile(soloDriving, "light", "dry");
    const heavy = bodyProfile(soloDriving, "heavy", "dry");
    expect(light.acceleration).toBeGreaterThan(soloDriving.acceleration);
    expect(light.maxSpeed).toBeLessThan(heavy.maxSpeed);
    expect(kartBodyStats.heavy.weight).toBeGreaterThan(kartBodyStats.light.weight);
    expect(bodyProfile(soloDriving, "balanced", "dry")).toBe(soloDriving);
  });

  it("wet weather lowers grip for everyone", () => {
    const wet = bodyProfile(soloDriving, "balanced", "wet");
    expect(wet.turnRate).toBeLessThan(soloDriving.turnRate);
    expect(wet.acceleration).toBeLessThan(soloDriving.acceleration);
  });

  it("mirrored tracks flip geometry but keep lap length and progress", () => {
    const base = polylineTrack("parkside-v1")!;
    const mirror = mirroredTrack("parkside-v1")!;
    expect(mirror.route.lapLength).toBeCloseTo(base.route.lapLength, 6);
    const flipped = mirror.lanePoint(100, 3);
    expect(flipped.x).toBeCloseTo(-base.lanePoint(100, -3).x, 6);
    expect(base.lanePoint(100, -3).z).toBeCloseTo(flipped.z, 6);
    expect(mirror.surfaceAt(flipped.x, flipped.z)).toBe("road");
  });

  it("bumping pushes the lighter kart further, and can be turned off", () => {
    const race = createKartRace(
      "bump",
      [
        { playerId: "p-a", name: "Ada", body: "light" },
        { playerId: "p-b", name: "Bo", body: "heavy" },
      ],
      { seedGrid: true, trackId: "parkside-v1" },
    );
    const [a, b] = race.drivers;
    a!.x = 0;
    a!.z = 0;
    b!.x = 1;
    b!.z = 0;
    resolveKartBumping(race);
    expect(Math.abs(a!.x)).toBeGreaterThan(Math.abs(b!.x - 1));
    expect(Math.hypot(b!.x - a!.x, b!.z - a!.z)).toBeCloseTo(1.7, 6);
    const off = createKartRace("off", [{ playerId: "p-a", name: "Ada" }], {
      bumping: false,
    });
    expect(off.bumping).toBe(false);
  });

  it("races accept five laps, mirror and weather; old settings still parse", () => {
    const race = createKartRace("rules", [{ playerId: "p-a", name: "Ada" }], {
      seedGrid: true,
      trackId: "parkside-v1",
      laps: 5,
      mirror: true,
      weather: "wet",
    });
    expect(race.laps).toBe(5);
    expect(race.mirror).toBe(true);
    expect(race.weather).toBe("wet");
    const advanced = reduceKartTimeline(race, [], 1000);
    expect(advanced.elapsedMs).toBe(1000);
    const { mirror, weather, bumping, itemFrequency, ...legacy } = defaultRoomSettings;
    const parsed = roomSettingsSchema.parse(legacy);
    expect(parsed.mirror).toBe(false);
    expect(parsed.weather).toBe("dry");
    expect(parsed.bumping).toBe(true);
    expect(parsed.itemFrequency).toBe("normal");
  });
});
