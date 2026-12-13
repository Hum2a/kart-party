import { describe, expect, it } from "vitest";
import { isMuted, readMutedNames, toggleMuted, writeMutedNames } from "./muted";

describe("per-player mute", () => {
  it("mutes by normalised name and toggles back", () => {
    const muted = toggleMuted([], "Bo Racer");
    expect(isMuted(muted, "bo racer")).toBe(true);
    expect(isMuted(muted, "Ada")).toBe(false);
    expect(isMuted(toggleMuted(muted, "BO RACER"), "Bo Racer")).toBe(false);
  });

  it("persists through storage and survives junk", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    } as Storage;
    writeMutedNames(["boracer"], storage);
    expect(readMutedNames(storage)).toEqual(["boracer"]);
    store.set("kart-party:muted-names", "not json");
    expect(readMutedNames(storage)).toEqual([]);
  });
});
