import { expect, test } from "@playwright/test";

// Freeze the date so the daily challenge and "What's new" badge are stable.
const fixedDate = new Date("2027-01-01T12:00:00Z");

/** Force the map fallback and the text results instead of drawing WebGL scenes. */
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

async function triggerScrollAnimations() {
  for (
    let y = 0;
    y <= document.documentElement.scrollHeight;
    y += window.innerHeight / 2
  ) {
    window.scrollTo(0, y);
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  window.scrollTo(0, 0);
}

test.describe("mobile visual baselines", () => {
  test("home screen", async ({ page }) => {
    await page.clock.setFixedTime(fixedDate);
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Kart Party", exact: true }),
    ).toBeVisible();
    await page.evaluate(triggerScrollAnimations);
    // Fixed box for the masked version link: its build commit changes per commit
    // and glyph widths would otherwise change the mask width.
    await page.addStyleTag({
      content:
        'footer a[href="/whats-new"] { display: inline-flex; width: 14rem; overflow: hidden; white-space: nowrap; }',
    });
    await page.waitForTimeout(400);
    await expect(page).toHaveScreenshot("home.png", {
      fullPage: true,
      // The build commit changes with every commit; mask only that link.
      mask: [page.locator('footer a[href="/whats-new"]')],
    });
  });

  test("practice setup screen", async ({ page }) => {
    await page.goto("/practice");
    await expect(
      page.getByRole("heading", { name: "Practice", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Start race" })).toBeVisible();
    await page.evaluate(triggerScrollAnimations);
    await page.waitForTimeout(400);
    await expect(page).toHaveScreenshot("setup.png", { fullPage: true });
  });

  test("online lobby screen", async ({ page }) => {
    await page.goto("/play");
    await expect(
      page.getByRole("heading", { name: "Race friends", exact: true }),
    ).toBeVisible();
    await page.getByRole("textbox", { name: "Your name" }).fill("Ada");
    await page.getByRole("checkbox", { name: /List on quick play/ }).uncheck();
    await page.getByRole("button", { name: "Create a room" }).click();
    await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
    await expect(page.getByRole("button", { name: "Start race" })).toBeEnabled();
    await expect(
      page.getByRole("heading", { name: "Next race", exact: true }),
    ).toBeVisible();
    // Give the masked room-code heading a fixed box so its mask matches every code.
    await page.addStyleTag({
      content:
        "main header h1 { display: block; width: 14rem; max-width: 100%; overflow: hidden; white-space: nowrap; }",
    });
    await page.waitForTimeout(400);
    await expect(page).toHaveScreenshot("lobby.png", {
      fullPage: true,
      // The four-letter room code is generated per room; hide its heading.
      mask: [page.locator("main header h1")],
    });
  });

  test("race HUD", async ({ page }) => {
    await page.addInitScript(disableWebGL);
    await page.goto("/practice?quick=1");
    await expect(
      page.getByRole("heading", { name: "Quick practice", exact: true }),
    ).toBeVisible();
    await page.clock.install({ time: fixedDate });
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1_000));
    await page.getByRole("button", { name: "Start quick race" }).click();
    const race = page.getByRole("region", { name: "Race", exact: true });
    await expect(race).toBeVisible();
    const mapToggle = page.getByRole("button", { name: "Use lightweight map" });
    if (await mapToggle.isVisible()) await mapToggle.click();
    await page.clock.runFor(5_000);
    await expect(race).toHaveAttribute("data-layout", "race");
    await expect(
      page.getByRole("button", { name: "Use 3D driving view" }),
    ).toBeVisible();
    await expect(page).toHaveScreenshot("race-hud.png");
  });

  test("results screen", async ({ page }) => {
    await page.addInitScript(disableWebGL);
    await page.goto("/practice?quick=1");
    await expect(
      page.getByRole("heading", { name: "Quick practice", exact: true }),
    ).toBeVisible();
    await page.clock.install({ time: fixedDate });
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1_000));
    await page.getByRole("button", { name: "Start quick race" }).click();
    const race = page.getByRole("region", { name: "Race", exact: true });
    await expect(race).toBeVisible();
    const mapToggle = page.getByRole("button", { name: "Use lightweight map" });
    if (await mapToggle.isVisible()) await mapToggle.click();
    await page.clock.runFor(3_100);
    await page.clock.runFor(47_000);
    await expect(
      page.getByRole("heading", { name: "Results", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Race results", exact: true }),
    ).toBeVisible();
    await page.clock.runFor(500);
    await expect(page).toHaveScreenshot("results.png");
  });
});
