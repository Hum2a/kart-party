import { expect, test, type Page } from "@playwright/test";
import { kartCpuInput, kartTrackId, type KartTrackId } from "@kart-party/game";
import { mapX, mapZ } from "../../apps/web/src/kart/navigation";

// Drive through the real lightweight renderer so this suite doesn't depend on GPU speed.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof getContext>
    ) {
      if (String(args[0]).includes("webgl")) return null;
      return Reflect.apply(getContext, this, args);
    } as typeof getContext;
  });
});

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { name, exact: true });

async function lightweight(page: Page) {
  const map = page.getByRole("button", { name: "Use lightweight map" });
  await expect(
    map.or(page.getByRole("button", { name: "Use 3D driving view" })),
  ).toBeVisible();
  if (await map.isVisible()) await map.click();
  await expect(page.locator('[aria-label="Your heading"]')).toBeVisible();
}

async function installDriver(page: Page) {
  await page.addInitScript(() => {
    let axes = [0];
    let buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [{ connected: true, index: 0, axes, buttons }],
    });
    window.addEventListener("playwright-driver", (event) => {
      const { steer, gas, brake, drift } = (event as CustomEvent).detail;
      axes = [steer];
      buttons = Array.from({ length: 16 }, (_, index) => {
        const pressed =
          (index === 0 && gas) || (index === 1 && brake) || (index === 5 && drift);
        return { pressed, value: Number(pressed) };
      });
    });
  });
  await page.clock.install();
}

async function driveRound(page: Page, result: string) {
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("playwright-driver", {
        detail: { steer: 0, gas: false, brake: false, drift: false },
      }),
    ),
  );
  await lightweight(page);
  await expect(page.getByRole("region", { name: "Race", exact: true })).toHaveAttribute(
    "data-layout",
    "race",
  );
  const road = page.locator("[data-track-road]");
  const track = (
    (await road.count()) ? await road.getAttribute("data-track-road") : kartTrackId
  ) as KartTrackId;
  const x0 = mapX(track, 0);
  const z0 = mapZ(track, 0);
  const scale = mapX(track, 1) - x0;
  let previous: { x: number; z: number } | undefined;
  for (let step = 0; step < 850; step++) {
    if (await heading(page, result).isVisible()) return;
    const pose = await page.evaluate(() => {
      const element = document.querySelector('[data-map-player="p-practice01"]');
      if (!element) return null;
      const path = element
        .querySelector('[aria-label="Your heading"]')
        ?.getAttribute("d");
      const group = element as SVGGElement;
      const matrix = group.transform.baseVal.numberOfItems
        ? group.transform.baseVal.getItem(0).matrix
        : null;
      const tip = path?.match(/^M([^ ]+) ([^L]+)/);
      if (!tip || !matrix) return null;
      return {
        x: matrix.e,
        z: matrix.f,
        heading: Math.atan2(Number(tip[2]), Number(tip[1])),
      };
    });
    if (pose) {
      const x = (pose.x - x0) / scale;
      const z = (pose.z - z0) / scale;
      const speed = previous ? Math.hypot(x - previous.x, z - previous.z) * 10 : 0;
      previous = { x, z };
      const input = kartCpuInput(
        { x, z, heading: pose.heading, speed },
        track,
        0.72,
        step * 100,
        0,
      );
      await page.evaluate(
        (detail) =>
          window.dispatchEvent(new CustomEvent("playwright-driver", { detail })),
        input,
      );
    }
    // Advance the browser's simulated clock through one real race tick.
    await page.clock.runFor(100);
  }
  await expect(heading(page, result)).toBeVisible();
}

test("persists settings across a reload", async ({ page }) => {
  await page.goto("/settings");
  await expect(heading(page, "Settings")).toBeVisible();
  const far = page.getByRole("radio", { name: /^Far/ });
  const contrast = page.getByRole("checkbox", { name: /^High contrast/ });
  await page.getByText("Far", { exact: true }).click();
  await expect(far).toBeChecked();
  await contrast.check();
  await page.reload();
  await expect(far).toBeChecked();
  await expect(contrast).toBeChecked();
});

test("captures, persists, cancels and resets remapped keys", async ({ page }) => {
  await page.goto("/settings");
  const change = page.getByRole("button", { name: "Change the key for Drift / boost" });
  await change.click();
  await expect(page.getByText(/^Press a key for Drift/)).toBeVisible();
  await page.keyboard.press("e");
  await expect(
    page.getByText("Drift / boost is now E. Use item is now Space."),
  ).toBeVisible();
  await page.reload();
  const keys = page.locator('[aria-label="Drift / boost keys"]');
  await expect(keys).toHaveText("E");
  await change.click();
  await expect(page.getByText(/^Press a key for Drift/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(keys).toHaveText("E");
  await page.getByRole("button", { name: "Reset keys" }).click();
  await expect(keys).toHaveText("Space");
});

test("driving school advances after accelerating with the remapped key", async ({
  page,
}) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Change the key for Accelerate" }).click();
  await expect(page.getByText(/^Press a key for Accelerate/)).toBeVisible();
  await page.keyboard.press("j");
  await expect(page.getByText(/^Accelerate is now J/)).toBeVisible();
  await page.goto("/school");
  await lightweight(page);
  await expect(heading(page, "Accelerate")).toBeVisible();
  await expect(page.getByRole("region", { name: "Race", exact: true })).toHaveAttribute(
    "data-layout",
    "race",
  );
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.down("j");
  try {
    await expect(heading(page, "Steer")).toBeVisible();
  } finally {
    await page.keyboard.up("j");
  }
  await expect(page.getByLabel("Accelerate, done", { exact: true })).toBeVisible();
});

async function rules(page: Page, group: string, value: string) {
  const options = page.getByRole("group", { name: group, exact: true });
  await options.getByText(value, { exact: true }).click();
  await expect(options.getByRole("radio", { name: value, exact: true })).toBeChecked();
}

test("finishes a clean time trial, then reloads and races its saved ghost", async ({
  page,
}) => {
  await installDriver(page);
  await page.goto("/practice");
  await rules(page, "Mode", "Time Trial");
  await rules(page, "Laps", "1");
  await page.getByText("50cc", { exact: true }).click();
  await page.getByRole("button", { name: "Start time trial" }).click();
  await driveRound(page, "Results");
  await expect(page.getByText(/New personal best:.*ghost saved/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Start time trial" }).click();
  await lightweight(page);
  await expect(page.locator('[data-map-player="ghost-best"]')).toBeVisible();
});

test("finishes all races in a Grand Prix and shows final standings", async ({
  page,
}) => {
  test.setTimeout(100_000);
  await installDriver(page);
  await page.goto("/practice");
  await rules(page, "Mode", "Grand Prix");
  await rules(page, "Laps", "1");
  await page.getByText("50cc", { exact: true }).click();
  await rules(page, "CPU racers", "0");
  await rules(page, "Items", "Off");
  await page.getByRole("button", { name: "Start Grand Prix" }).click();
  for (let race = 0; race < 3; race++) {
    await driveRound(page, race < 2 ? "Results" : "Grand Prix complete");
    if (race < 2)
      await page.getByRole("button", { name: /^Next race:/ }).press("Enter");
  }
  const standings = page.getByRole("table", { name: "Grand Prix standings" });
  await expect(
    standings.getByRole("row").filter({ hasText: "YOU" }).getByRole("cell").last(),
  ).toHaveText("45");
});
