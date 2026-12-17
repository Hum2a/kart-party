import { expect, test } from "@playwright/test";

import type { ServerMessage } from "@kart-party/game";

type Frame = string | Buffer;

for (const rtt of [100, 150, 200]) {
  test(`the HUD warns and clears on projectile replay at ${rtt} ms RTT`, async ({
    page,
    baseURL,
  }) => {
    const local = new URL(baseURL!);
    if (!["127.0.0.1", "localhost", "[::1]"].includes(local.hostname)) {
      throw new Error("Projectile replay is restricted to a loopback test server");
    }

    // Use the real room and WebSocket client, but replay one cosmetic projectile
    // into server-to-browser snapshots. This tests HUD delivery, not server hits.
    const oneWayDelayMs = rtt / 2;
    let playerId: string | undefined;
    let stage: "waiting" | "incoming" | "miss" = "waiting";
    let firstPoseMs: number | undefined;
    let missFrames = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    function delay(send: (frame: Frame) => void, frame: Frame) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        send(frame);
      }, oneWayDelayMs);
      timers.add(timer);
    }
    const clear = () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };

    await page.routeWebSocket(
      (url) =>
        url.host === local.host && /^\/api\/rooms\/[A-Z]{4}\/ws$/.test(url.pathname),
      (client) => {
        const room = client.connectToServer();
        client.onMessage((frame) => delay((value) => room.send(value), frame));
        room.onMessage((frame) => {
          if (typeof frame === "string") {
            const message = JSON.parse(frame) as ServerMessage;
            if (message.type === "welcome") playerId = message.playerId;
            if (message.type === "race" && stage !== "waiting") {
              const { race } = message;
              const driver = race.participants.find((row) => row.playerId === playerId);
              if (race.presentation?.version === 3 && driver?.status === "RACING") {
                firstPoseMs ??= race.elapsedMs;
                const distance = Math.max(
                  3,
                  32 - (race.elapsedMs - firstPoseMs) * 0.035,
                );
                race.presentation.items.projectiles = [
                  {
                    id: "projectile-9001",
                    kind: "tennis",
                    x: driver.x + distance,
                    z: driver.z + (stage === "miss" ? 8 : 0),
                    height: driver.height ?? 0,
                    createdAt: firstPoseMs,
                  },
                ];
                frame = JSON.stringify(message);
                if (stage === "miss") missFrames++;
              }
            }
          }
          delay((value) => client.send(value), frame);
        });
        client.onClose((code, reason) => {
          clear();
          room.close({ code, reason });
        });
        room.onClose((code, reason) => {
          clear();
          client.close({ code, reason });
        });
      },
    );

    await page.goto("/play");
    await page.getByRole("textbox", { name: "Your name" }).fill("Warning test");
    await page.getByRole("button", { name: "Create a room" }).click();
    await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
    await page.getByRole("button", { name: "Start race" }).click();
    const map = page.getByRole("button", { name: "Use lightweight map" });
    const usingMap = page.getByRole("button", { name: "Use 3D driving view" });
    await expect(map.or(usingMap)).toBeVisible();
    if (await map.isVisible()) await map.click();
    await expect(page.getByRole("slider", { name: "Steering" })).toBeEnabled();
    const warning = page
      .getByRole("status")
      .filter({ hasText: "Incoming tennis ball" });
    await expect(warning).toHaveCount(0);
    stage = "incoming";
    await expect(warning).toBeVisible();
    stage = "miss";
    await expect.poll(() => missFrames).toBeGreaterThanOrEqual(2);
    await expect(warning).toHaveCount(0);
  });
}
