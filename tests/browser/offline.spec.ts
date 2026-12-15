import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

const { version } = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
) as { version: string };

test("installed app shows release notes and starts driving school and practice offline", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  // Lazy routes are stored on first use, not in the install cache. Open them
  // once online so the installed copy can open them again with no network.
  await page.getByRole("link", { name: /What’s new/ }).click();
  await expect(
    page.getByRole("heading", { name: "What’s new", exact: true }),
  ).toBeVisible();
  await page.goto("/");
  await page.getByRole("link", { name: "Driving school" }).click();
  await expect(page.getByText(/^Driving school · Step 1/)).toBeVisible();
  await page.goto("/");
  await page.getByRole("link", { name: "Quick practice" }).click();
  await page.getByRole("button", { name: "Start quick race" }).click();
  await expect(page.getByRole("region", { name: "Race", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use lightweight map" }).click();
  await expect(page.getByRole("slider", { name: "Steering" })).toBeEnabled();
  await page.evaluate((seenVersion) => {
    localStorage.removeItem(`kart-party:release-seen:${seenVersion}`);
  }, version);
  await page.goto("/");
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Kart Party", exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  expect(
    await page.evaluate(() =>
      fetch("/api/health").then(
        () => true,
        () => false,
      ),
    ),
  ).toBe(false);

  const unreadRelease = page.getByRole("link", { name: "What’s new New", exact: true });
  await expect(unreadRelease).toBeVisible();
  await unreadRelease.click();
  await expect(
    page.getByRole("heading", { name: "What’s new", exact: true }),
  ).toBeFocused();
  await expect(page.getByText(`You’re playing Kart Party ${version}.`)).toBeVisible();
  await expect(page.getByRole("article").first()).toContainText(`v${version}`);
  await page.getByRole("link", { name: "Back to home" }).click();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("link", { name: "What’s new", exact: true }),
  ).toBeVisible();
  await expect(unreadRelease).toHaveCount(0);

  await page.getByRole("link", { name: "Driving school" }).click();
  await expect(page.getByText(/^Driving school · Step 1/)).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Quick practice" }).click();
  await page.getByRole("button", { name: "Start quick race" }).click();
  await expect(page.getByRole("region", { name: "Race", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use lightweight map" }).click();
  await expect(page.getByRole("slider", { name: "Steering" })).toBeEnabled();
});
