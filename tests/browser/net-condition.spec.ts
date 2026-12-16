import { expect, test, type Page } from "@playwright/test";

import type { ServerMessage } from "@kart-party/game";

type Frame = string | Buffer;

function frameType(frame: Frame) {
  return typeof frame === "string" ? JSON.parse(frame).type : undefined;
}

// Model 150 ms nominal round trip with 100 ms peak-to-peak jitter in each
// direction. Preserve WebSocket ordering among forwarded messages. A lost
// update means a whole replaceable message, not corrupted TCP bytes.
const delays = [25, 125, 75, 100, 50];

async function condition(page: Page, baseURL: string) {
  const local = new URL(baseURL);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(local.hostname)) {
    throw new Error("Game network conditioning requires a loopback test server");
  }
  const counts = { snapshots: 0, dropped: 0, cpuFinished: false };
  await page.routeWebSocket(
    (url) =>
      url.host === local.host && /^\/api\/rooms\/[A-Z]{4}\/ws$/.test(url.pathname),
    (client) => {
      const server = client.connectToServer();
      const timers = new Set<ReturnType<typeof setTimeout>>();
      function forward(send: (frame: Frame) => void) {
        let sequence = 0;
        let last = 0;
        return (frame: Frame) => {
          const deadline = Math.max(
            last,
            performance.now() + delays[sequence++ % delays.length]!,
          );
          last = deadline;
          const timer = setTimeout(
            () => {
              timers.delete(timer);
              send(frame);
            },
            Math.ceil(deadline - performance.now()),
          );
          timers.add(timer);
        };
      }
      const toRoom = forward((frame) => server.send(frame));
      const toBrowser = forward((frame) => client.send(frame));
      client.onMessage(toRoom);
      server.onMessage((frame) => {
        if (frameType(frame) === "race") {
          const { race } = JSON.parse(String(frame)) as Extract<
            ServerMessage,
            { type: "race" }
          >;
          if (!race.ended && ++counts.snapshots % 20 === 0) {
            counts.dropped++;
            return;
          }
          counts.cpuFinished ||= race.leaderboard.some(
            (row) => row.cpu && row.timeMs !== null,
          );
        }
        toBrowser(frame);
      });
      function clear() {
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
      }
      client.onClose((code, reason) => {
        clear();
        server.close({ code, reason });
      });
      server.onClose((code, reason) => {
        clear();
        client.close({ code, reason });
      });
    },
  );
  return counts;
}

async function retire(page: Page) {
  await page.getByRole("button", { name: "Controls", exact: true }).click();
  await page.getByRole("button", { name: "Retire from this race…" }).click();
  await page.getByRole("button", { name: "Retire", exact: true }).click();
}

test("two clients agree on race results after delayed and missing gameplay updates", async ({
  page: host,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const guestContext = await browser.newContext({ baseURL, serviceWorkers: "block" });
  try {
    const guest = await guestContext.newPage();
    const hostStats = await condition(host, baseURL!);
    const guestStats = await condition(guest, baseURL!);
    await host.goto("/play");
    await host.getByRole("textbox", { name: "Your name" }).fill("Test host");
    await host.getByRole("button", { name: "Create a room" }).click();
    await expect(host).toHaveURL(/\/r\/[A-Z]{4}$/);
    for (const [group, value] of [
      ["Laps", "1"],
      ["CPU racers", "1"],
    ]) {
      const choices = host.getByRole("group", { name: group, exact: true });
      await choices.getByText(value, { exact: true }).click();
      await expect(
        choices.getByRole("radio", { name: value, exact: true }),
      ).toBeChecked();
    }
    await guest.goto(host.url());
    await guest.getByRole("textbox", { name: "Your name" }).fill("Test guest");
    await guest.getByRole("button", { name: /join/i }).click();
    await guest.getByRole("button", { name: /^I.m ready$/i }).click();
    await host.getByRole("button", { name: "Start race" }).click();
    for (const page of [host, guest]) {
      await page.bringToFront();
      const map = page.getByRole("button", { name: "Use lightweight map" });
      const usingMap = page.getByRole("button", { name: "Use 3D driving view" });
      await expect(map.or(usingMap)).toBeVisible();
      if (await map.isVisible()) await map.click();
      await expect(page.getByRole("slider", { name: "Steering" })).toBeEnabled();
    }
    await expect
      .poll(() => Math.min(hostStats.dropped, guestStats.dropped))
      .toBeGreaterThan(0);
    await expect
      .poll(() => hostStats.cpuFinished && guestStats.cpuFinished, {
        timeout: 40_000,
        message: "The CPU must finish a lap on both conditioned clients",
      })
      .toBe(true);
    for (const page of [guest, host]) {
      await page.bringToFront();
      await retire(page);
    }
    const resultRows = (page: Page) =>
      page.getByRole("list", { name: "Race results" }).getByRole("listitem");
    await expect(resultRows(host)).toHaveCount(3, { timeout: 45_000 });
    await expect(resultRows(guest)).toHaveCount(3, { timeout: 45_000 });
    await expect(resultRows(host).first()).not.toContainText("DNF");
    const standings = async (page: Page) =>
      (await resultRows(page).allTextContents()).map((text) =>
        text.replace(/(Test (?:host|guest))YOU/g, "$1").trim(),
      );
    await expect.poll(() => standings(guest)).toEqual(await standings(host));
    for (const driver of ["Test host", "Test guest"]) {
      await expect(resultRows(host).filter({ hasText: driver })).toContainText(
        "Retired",
      );
    }
  } finally {
    await guestContext.close();
  }
});
