import { describe, expect, it } from "vitest";
import {
  applyKartSetting,
  defaultKartVfxPreset,
  exportKartLookPreset,
  exportKartVfxPreset,
  isNeutralKartGrade,
  kartLookPresets,
  kartSettingChangeSchema,
  kartSettingDefaults,
  kartSettingsSchema,
  kartSpectatorView,
  kartVfxBudgets,
  kartVfxPresetSchema,
  neutralKartLook,
  resolveKartSettings,
} from "../src/index.ts";

describe("kart room settings", () => {
  it("fills in defaults and applies a host change, keeping the last twenty", () => {
    expect(resolveKartSettings(undefined)).toEqual(kartSettingDefaults);
    expect(resolveKartSettings({ steering: "slider" })).toMatchObject({
      steering: "slider",
      prediction: "on",
    });
    expect(kartSettingsSchema.safeParse({ glide: "on", extra: true }).success).toBe(
      false,
    );
    expect(
      kartSettingChangeSchema.safeParse({ key: "glide", value: "sideways" }).success,
    ).toBe(false);

    let current = applyKartSetting({}, { key: "glide", value: "off" }, 0);
    expect(current).toEqual({
      settings: { glide: "off" },
      history: [{ atMs: 0, key: "glide", value: "off" }],
    });
    for (let i = 1; i <= 21; i++) {
      current = applyKartSetting(
        current,
        { key: "countdown", value: i % 2 === 0 ? "none" : "prompt-tail" },
        i,
      );
    }
    expect(current.history).toHaveLength(20);
    expect(current.history[0]!.atMs).toBe(2);
    expect(current.history.at(-1)!.atMs).toBe(21);
    expect(current.settings.countdown).toBe("prompt-tail");
    expect(current.settings.glide).toBe("off");
  });
});

describe("spectator camera", () => {
  const drivers = [
    { playerId: "a", number: 2, progress: 0.2, status: "RACING" as const },
    { playerId: "b", number: 1, progress: 0.8, status: "RACING" as const },
    { playerId: "c", number: 3, progress: 1, status: "FINISHED" as const },
    { playerId: "d", number: 4, progress: 0.1, status: "RACING" as const },
  ];

  it("stays wide on the map and overview, and follows the leader otherwise", () => {
    expect(kartSpectatorView("map", drivers, 0)).toEqual({ mode: "map" });
    expect(kartSpectatorView("overview", drivers, 0)).toEqual({ mode: "overview" });
    expect(kartSpectatorView("follow", drivers, 9_000)).toEqual({
      mode: "follow",
      followPlayerId: "b",
    });
    expect(kartSpectatorView("follow", [], 0)).toEqual({ mode: "overview" });
  });

  it("cuts between the leading three on the director clock", () => {
    expect(kartSpectatorView("director", drivers, 0).followPlayerId).toBe("b");
    expect(kartSpectatorView("director", drivers, 8_000).followPlayerId).toBe("a");
    expect(kartSpectatorView("director", drivers, 16_000).followPlayerId).toBe("d");
    expect(kartSpectatorView("director", drivers, Number.NaN).followPlayerId).toBe("b");
    expect(kartSpectatorView("director", drivers, -100).followPlayerId).toBe("b");
  });

  it("breaks a progress tie by the lower race number", () => {
    const tied = [
      { playerId: "slow", number: 4, progress: 0.4, status: "RACING" as const },
      { playerId: "early", number: 1, progress: 0.4, status: "RACING" as const },
    ];
    expect(kartSpectatorView("follow", tied, 0)).toEqual({
      mode: "follow",
      followPlayerId: "early",
    });
  });

  it("falls back to race number when nobody is still racing", () => {
    const parked = [
      { playerId: "c", number: 3, progress: 1, status: "FINISHED" as const },
      { playerId: "a", number: 1, progress: 0.4, status: "DNF" as const },
    ];
    expect(kartSpectatorView("follow", parked, 0)).toEqual({
      mode: "follow",
      followPlayerId: "a",
    });
  });
});

describe("presentation presets", () => {
  it("exports a visual-effects preset and rejects one that is not a preset", () => {
    const exported = exportKartVfxPreset(defaultKartVfxPreset);
    expect(kartVfxPresetSchema.parse(JSON.parse(exported))).toEqual(
      defaultKartVfxPreset,
    );
    expect(kartVfxBudgets.low.particles).toBeLessThan(
      kartVfxBudgets.balanced.particles,
    );
    expect(kartVfxBudgets.balanced.skids).toBeLessThan(kartVfxBudgets.high.skids);
    expect(() => exportKartVfxPreset({ version: 1, enabled: true })).toThrow();
  });

  it("treats a switched-off or untouched grade as neutral", () => {
    expect(isNeutralKartGrade(neutralKartLook)).toBe(true);
    expect(isNeutralKartGrade({ ...neutralKartLook, enabled: false })).toBe(true);
    expect(
      isNeutralKartGrade({
        ...neutralKartLook,
        grading: { ...neutralKartLook.grading, enabled: false },
      }),
    ).toBe(true);
    expect(
      isNeutralKartGrade({
        ...neutralKartLook,
        grading: { ...neutralKartLook.grading, toneMapping: "aces" },
      }),
    ).toBe(false);
    expect(isNeutralKartGrade(kartLookPresets.warm)).toBe(false);
    expect(isNeutralKartGrade(kartLookPresets.crisp)).toBe(false);
    const tinted = {
      ...neutralKartLook,
      grading: {
        ...neutralKartLook.grading,
        hsl: {
          ...neutralKartLook.grading.hsl,
          cyan: { hue: 2, saturation: 0, lightness: 0 },
        },
      },
    };
    expect(isNeutralKartGrade(tinted)).toBe(false);
    expect(kartLookPresets.daylight.environment.enabled).toBe(true);
    expect(kartLookPresets.cool.grading.temperature).toBeLessThan(0);
    expect(kartLookPresets.race.optics.wind.enabled).toBe(true);
    expect(JSON.parse(exportKartLookPreset(kartLookPresets.race))).toEqual(
      kartLookPresets.race,
    );
  });
});
