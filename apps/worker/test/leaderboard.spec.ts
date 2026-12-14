import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { kartTrackId, leaderboardRulesVersion } from "@kart-party/game";

/** A steady lap of the Party Ring (radius 42 m) at the given speed. */
function ringGhost(speed = 20) {
  const lapMetres = Math.PI * 2 * 42;
  const timeMs = Math.round((lapMetres / speed) * 1000);
  const poses: number[] = [];
  for (let t = 0; t <= timeMs; t += 100) {
    const angle = ((t / 1000) * speed) / 42;
    poses.push(42 * Math.cos(angle), 42 * Math.sin(angle), angle + Math.PI / 2);
  }
  return {
    version: 1,
    trackId: kartTrackId,
    laps: 1,
    speedClass: "100",
    timeMs,
    lapsMs: [timeMs],
    recordedAt: 0,
    poses,
  };
}

const submit = (deviceId: string, name: string, ghost: unknown) =>
  SELF.fetch("https://kart.test/api/leaderboard", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceId, name, ghost }),
  });
const board = () =>
  SELF.fetch(
    `https://kart.test/api/leaderboard?trackId=${kartTrackId}&laps=1&speedClass=100`,
  );

describe("leaderboard endpoints", () => {
  it("accepts a verified run and shows display names only", async () => {
    const response = await submit("device-alpha-123456", "Ada", ringGhost());
    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      placed: boolean;
      entries: Record<string, unknown>[];
    };
    expect(body.placed).toBe(true);
    expect(body.entries[0]).toMatchObject({ name: "Ada" });
    expect(body.entries[0]).not.toHaveProperty("deviceId");
    expect(body.entries[0]).not.toHaveProperty("deviceHash");

    const listed = await board();
    expect(listed.status).toBe(200);
    const listedBody = (await listed.json()) as {
      board: { rulesVersion: string };
      entries: unknown[];
    };
    expect(listedBody.board.rulesVersion).toBe(leaderboardRulesVersion);
    expect(listedBody.entries.length).toBeGreaterThan(0);
  });

  it("keeps one best entry per device", async () => {
    await submit("device-beta-1234567", "Bo", ringGhost(18));
    const faster = await submit("device-beta-1234567", "Bo", ringGhost(21));
    const body = (await faster.json()) as { entries: { name: string }[] };
    expect(body.entries.filter((entry) => entry.name === "Bo")).toHaveLength(1);
    const slower = await submit("device-beta-1234567", "Bo Renamed", ringGhost(17));
    const slowerBody = (await slower.json()) as {
      entries: { name: string; timeMs: number }[];
    };
    const mine = slowerBody.entries.filter((entry) => entry.name.startsWith("Bo"));
    expect(mine).toHaveLength(1);
    expect(mine[0]!.timeMs).toBe(ringGhost(21).timeMs);
  });

  it("rejects invented times and filtered names", async () => {
    const invented = await submit("device-gamma-123456", "Cy", {
      ...ringGhost(),
      timeMs: 1_000,
      lapsMs: [1_000],
    });
    expect(invented.status).toBe(422);
    const filtered = await submit("device-gamma-123456", "admin", ringGhost());
    expect(filtered.status).toBe(400);
  });

  it("hides an entry reported by enough distinct devices", async () => {
    await submit("device-delta-123456", "Dee", ringGhost(22));
    const listed = (await (await board()).json()) as {
      board: unknown;
      entries: { id: string; name: string }[];
    };
    const target = listed.entries.find((entry) => entry.name === "Dee")!;
    for (const reporter of [
      "reporter-one-12345",
      "reporter-two-12345",
      "reporter-three-123",
    ]) {
      const response = await SELF.fetch("https://kart.test/api/leaderboard/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: reporter,
          board: listed.board,
          entryId: target.id,
        }),
      });
      expect(response.status).toBe(200);
    }
    const after = (await (await board()).json()) as { entries: { name: string }[] };
    expect(after.entries.some((entry) => entry.name === "Dee")).toBe(false);
  });

  it("rejects unknown boards", async () => {
    const response = await SELF.fetch(
      "https://kart.test/api/leaderboard?trackId=nope&laps=1&speedClass=100",
    );
    expect(response.status).toBe(400);
  });
});

describe("anonymous error counting", () => {
  it("accepts version and kind only, and rejects anything personal", async () => {
    const ok = await SELF.fetch("https://kart.test/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: "0.2.0", kind: "render" }),
    });
    expect(ok.status).toBe(204);
    const personal = await SELF.fetch("https://kart.test/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: "0.2.0", kind: "render", name: "Ada" }),
    });
    expect(personal.status).toBe(400);
    const junk = await SELF.fetch("https://kart.test/api/errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: "latest", kind: "render" }),
    });
    expect(junk.status).toBe(400);
  });
});
