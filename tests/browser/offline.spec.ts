import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

test("installed app opens home and driving school and starts quick practice offline", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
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

  await page.getByRole("link", { name: "Driving school" }).click();
  await expect(page.getByText(/^Driving school · Step 1/)).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Quick practice" }).click();
  await page.getByRole("button", { name: "Start quick race" }).click();
  await expect(page.getByRole("region", { name: "Race", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Use lightweight map" }).click();
  await expect(page.getByRole("slider", { name: "Steering" })).toBeEnabled();
});
