import { devices, expect, test, type Page } from "@playwright/test";
import {
  kartCpuInput,
  kartTrackCatalogue,
  type KartRaceView,
  type ServerMessage,
} from "@kart-party/game";

// The sustained map-mode race uses its own Chromium launch.
test.use({ launchOptions: { args: ["--disable-gpu"] } });

async function useMap(page: Page) {
  const switchToMap = page.getByRole("button", { name: "Use lightweight map" });
  const switchTo3D = page.getByRole("button", { name: "Use 3D driving view" });
  await expect(switchToMap.or(switchTo3D)).toBeVisible({ timeout: 25_000 });
  if (await switchToMap.isVisible()) await switchToMap.click();
  await expect(page.getByRole("slider", { name: "Steering" })).toBeEnabled();
}

// Keep this flow focused on networking and controls on runners without a GPU.
function disableWebGL() {
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    ...args: Parameters<typeof getContext>
  ) {
    if (String(args[0]).startsWith("webgl") || String(args[0]) === "experimental-webgl")
      return null;
    return Reflect.apply(getContext, this, args);
  } as typeof getContext;
}

test("home keeps the engine lazy, and two devices can race, rejoin and rematch", async ({
  page: host,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await host.addInitScript(disableWebGL);
  const engineLoads: string[] = [];
  host.on("request", (request) => {
    if (/\/(?:driver-rig|KartCanvas)-[^/]+\.js$/.test(request.url()))
      engineLoads.push(request.url());
  });
  let race: KartRaceView | undefined;
  const sentTypes = new Set<string>();
  let sentThrottle = false;
  host.on("websocket", (socket) => {
    if (!new URL(socket.url()).pathname.endsWith("/ws")) return;
    socket.on("framereceived", ({ payload }) => {
      const message = JSON.parse(String(payload)) as ServerMessage;
      if (message.type === "race") race = message.race;
    });
    socket.on("framesent", ({ payload }) => {
      const message = JSON.parse(String(payload));
      sentTypes.add(message.type);
      if (message.type === "input" && message.input.gas) sentThrottle = true;
    });
  });
  // Provide a standard controller to the same input reader used by real racers.
  await host.addInitScript(() => {
    let controls = { steer: 0, gas: false, brake: false };
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [
        {
          connected: true,
          index: 0,
          axes: [controls.steer],
          buttons: [{ pressed: controls.gas }, { pressed: controls.brake }],
        },
      ],
    });
    window.addEventListener("race-test-controls", (event) => {
      controls = (event as CustomEvent<typeof controls>).detail;
    });
  });

  const health = await host.request.get("/api/health");
  expect(await health.json()).toMatchObject({ ok: true });
  await host.goto("/");
  await expect(
    host.getByRole("heading", { name: `${kartTrackCatalogue.length} tracks` }),
  ).toBeVisible();
  // The home page stays light. The lobby warms the race chunk while the host waits.
  expect(engineLoads).toEqual([]);
  await host.getByRole("link", { name: "Race friends" }).click();
  await host.getByRole("textbox", { name: "Your name" }).fill("Audit host");
  await host.getByRole("button", { name: "Create a room" }).click();
  await expect(host).toHaveURL(/\/r\/[A-Z]{4}$/);
  await expect(host.getByRole("button", { name: "Start race" })).toBeEnabled();
  await expect.poll(() => engineLoads.length).toBeGreaterThan(0);
  for (const [group, value] of [
    ["Laps", "1"],
    ["CPU racers", "0"],
    ["Items", "Off"],
  ]) {
    const choices = host.getByRole("group", { name: group, exact: true });
    await choices.getByText(value, { exact: true }).click();
    await expect(
      choices.getByRole("radio", { name: value, exact: true }),
    ).toBeChecked();
  }

  const guestContext = await browser.newContext({
    ...devices["Pixel 7"],
    baseURL,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    await guestContext.addInitScript(disableWebGL);
    const guest = await guestContext.newPage();
    await guest.goto(host.url());
    await guest.getByRole("textbox", { name: "Your name" }).fill("Audit guest");
    await guest.getByRole("button", { name: /join/i }).click();
    const ready = guest.getByRole("button", { name: /^I.m ready$/i });
    await expect(ready).toBeEnabled();
    await ready.click();
    await host.getByRole("button", { name: "Start race" }).click();
    await expect(
      guest.getByRole("region", { name: "Race", exact: true }),
    ).toBeVisible();
    expect(
      await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);

    await guest.reload({ waitUntil: "domcontentloaded" });
    await useMap(guest);
    await expect(guest.getByRole("textbox", { name: "Your name" })).toHaveCount(0);
    await guest.getByRole("button", { name: "Controls", exact: true }).click();
    await guest.getByRole("button", { name: "Retire from this race…" }).click();
    await guest.getByRole("button", { name: "Retire", exact: true }).click();
    await expect(guest.getByText("Retired", { exact: true })).toBeVisible();

    await host.bringToFront();
    await useMap(host);
    await expect(host.getByText(/Gamepad connected/i)).toBeVisible();
    // The game's controller logic provides a repeatable line via the public race view.
    let lastElapsed = -1;
    const driveBy = Date.now() + 40_000;
    while (Date.now() < driveBy && race && !race.ended) {
      const self = race.participants.find(
        (driver) => driver.playerId === race?.selfPlayerId,
      );
      if (!self || self.status !== "RACING") break;
      if (race.elapsedMs !== lastElapsed) {
        lastElapsed = race.elapsedMs;
        const control = kartCpuInput(self, race.trackId, 0.9, race.elapsedMs, 0);
        const deadzone = 0.15;
        const axis =
          Math.sign(control.steer) *
          (deadzone + Math.abs(control.steer) * (1 - deadzone));
        await host.evaluate(
          (detail) =>
            window.dispatchEvent(new CustomEvent("race-test-controls", { detail })),
          { steer: axis, gas: control.gas, brake: control.brake },
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    expect(sentThrottle).toBe(true);
    const hostResult = host
      .getByRole("list", { name: "Race results" })
      .getByRole("listitem")
      .filter({ hasText: "Audit host" });
    await expect(hostResult).toContainText(/1st.*Audit host/, { timeout: 12_000 });
    await expect(hostResult).not.toContainText("DNF");
    expect(sentTypes.has("finish")).toBe(false);

    await guest.bringToFront();
    await expect(guest.getByRole("list", { name: "Race results" })).toContainText(
      "Retired",
    );
    await expect(ready).toBeEnabled();
    await ready.click();
    await host.bringToFront();
    await host.getByRole("button", { name: "Race again" }).click();
    await expect(host.getByRole("region", { name: "Race", exact: true })).toBeVisible();
  } finally {
    await guestContext.close();
  }
});

test("Data Saver keeps the race engine unloaded in the lobby", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true } });
    // Run any scheduled prewarm immediately so this test does not depend on idle timing.
    window.requestIdleCallback = (callback) =>
      window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 50 }), 0);
  });

  const engineLoads: string[] = [];
  page.on("request", (request) => {
    if (/\/(?:driver-rig|KartCanvas)-[^/]+\.js$/.test(request.url()))
      engineLoads.push(request.url());
  });

  await page.goto("/");
  await page.getByRole("link", { name: "Race friends" }).click();
  await page.getByRole("textbox", { name: "Your name" }).fill("Data Saver host");
  await page.getByRole("button", { name: "Create a room" }).click();
  await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
  await expect(page.getByRole("button", { name: "Start race" })).toBeEnabled();
  expect(engineLoads).toEqual([]);
});
