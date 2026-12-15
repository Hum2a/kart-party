import { describe, expect, it } from "vitest";
import { incomingItem, type ItemSnapshot } from "./incoming-item";

const driver = { x: 0, z: 0, heading: 0, speed: 0, height: 0 };
function snapshot(elapsedMs: number, x: number, z = 0): ItemSnapshot {
  return {
    raceId: "race",
    elapsedMs,
    items: [{ id: "item", kind: "tennis", createdAt: 0, x, z, height: 0 }],
  };
}

describe("incoming projectile warning", () => {
  it.each([100, 150, 200])("is shown before a hit with %i ms modelled RTT", (rtt) => {
    // 10 Hz authoritative movement snapshots and a symmetric deterministic
    // delivery queue. An authoritative hit is scripted for 1000 ms; this
    // measures what the player can see, not a new collision calculation.
    const arrival = Array.from({ length: 10 }, (_, i) => ({
      at: i * 100 + rtt / 2,
      snapshot: snapshot(i * 100, (1000 - i * 100) * 0.035),
    }));
    const index = arrival.findIndex(
      ({ snapshot: next }, i) =>
        i > 0 && incomingItem(arrival[i - 1]!.snapshot, next, driver) === "tennis",
    );
    expect(index).toBeGreaterThanOrEqual(0);
    expect(1000 - arrival[index]!.at).toBe(400 - rtt / 2);
  });

  it("does not warn when the projectile is leaving or will pass beside the driver", () => {
    expect(
      incomingItem(snapshot(600, 10), snapshot(700, 13.5), driver),
    ).toBeUndefined();
    expect(
      incomingItem(snapshot(600, 10, 4), snapshot(700, 6.5, 4), driver),
    ).toBeUndefined();
  });

  it("ignores stale and different-race samples", () => {
    expect(incomingItem(snapshot(100, 21), snapshot(700, 6.5), driver)).toBeUndefined();
    expect(
      incomingItem({ ...snapshot(600, 10), raceId: "old" }, snapshot(700, 6.5), driver),
    ).toBeUndefined();
  });
});
