import { z } from "zod";
import type { DrivingProfile } from "./kart-driving.ts";

/**
 * Kart bodies (#48): three original shells with honest trade-offs, applied in
 * the shared rulebook so the room validates them online. Light accelerates
 * and turns best but is slowest at the top and easiest to bump; heavy is the
 * reverse; balanced is the kart everyone already knows.
 */
export const kartBodies = ["light", "balanced", "heavy"] as const;
export type KartBody = (typeof kartBodies)[number];
export const kartBodySchema = z.enum(kartBodies);

export type KartBodyStats = {
  name: string;
  blurb: string;
  /** Relative weight for kart-to-kart bumping. */
  weight: number;
  topSpeed: number;
  acceleration: number;
  handling: number;
};
export const kartBodyStats: Record<KartBody, KartBodyStats> = {
  light: {
    name: "Feather",
    blurb: "Quick off the line and nimble, but slower flat out and easy to nudge.",
    weight: 0.8,
    topSpeed: 0.97,
    acceleration: 1.12,
    handling: 1.1,
  },
  balanced: {
    name: "All-rounder",
    blurb: "No strengths, no weaknesses. The kart you already know.",
    weight: 1,
    topSpeed: 1,
    acceleration: 1,
    handling: 1,
  },
  heavy: {
    name: "Boulder",
    blurb: "Slow to get going, fastest flat out, and hard to move in a bump.",
    weight: 1.3,
    topSpeed: 1.04,
    acceleration: 0.9,
    handling: 0.92,
  },
};

/** Weather for a race (#50). Wet lowers grip for everyone equally. */
export const kartWeathers = ["dry", "wet", "sunset", "night"] as const;
export type KartWeather = (typeof kartWeathers)[number];
export const kartWeatherSchema = z.enum(kartWeathers);
export const kartWeatherNames: Record<KartWeather, string> = {
  dry: "Dry",
  wet: "Wet",
  sunset: "Sunset",
  night: "Night",
};

/** Apply body stats and weather grip to a driving profile. */
export function bodyProfile(
  profile: DrivingProfile,
  body: KartBody | undefined,
  weather: KartWeather | undefined,
): DrivingProfile {
  const stats = kartBodyStats[body ?? "balanced"];
  const wet = weather === "wet";
  if (stats === kartBodyStats.balanced && !wet) return profile;
  return {
    ...profile,
    maxSpeed: profile.maxSpeed * stats.topSpeed,
    acceleration: profile.acceleration * stats.acceleration * (wet ? 0.92 : 1),
    power: profile.power * stats.topSpeed ** 3,
    turnRate: profile.turnRate * stats.handling * (wet ? 0.85 : 1),
    ...(profile.lowSpeedTurnRate
      ? { lowSpeedTurnRate: profile.lowSpeedTurnRate * stats.handling }
      : {}),
    drag: profile.drag * (wet ? 1.15 : 1),
  };
}
