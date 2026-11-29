import { expect, test } from "@playwright/test";

test("offers a way back from a missing room invite", async ({ page }) => {
  const [missing] = await Promise.all([
    page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/rooms/AAAA",
    ),
    page.goto("/r/AAAA"),
  ]);
  expect(missing.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "This room has closed" }),
  ).toBeVisible();
  const back = page.getByRole("link", { name: "Back", exact: true });
  await expect(back).toHaveAttribute("href", "/play");
  await back.press("Enter");
  await expect(page.getByRole("heading", { name: "Race friends" })).toBeVisible();
});

test("returns home from a failed lazy route", async ({ page }) => {
  await page.route("**/assets/PracticePage-*.js", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("link", { name: "Practise solo" }).click();
  const recovery = page.getByRole("heading", { name: /screen couldn.t load/ });
  await expect(recovery).toBeFocused();
  await expect(page.getByRole("button", { name: "Reload page" })).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Kart Party", exact: true }),
  ).toBeVisible();
});

test("keeps practice playable when the circuit bundle is unavailable", async ({
  page,
}) => {
  await page.route("**/assets/KartCanvas-*.js", (route) => route.abort());
  await page.goto("/");
  await page.getByRole("link", { name: "Quick practice" }).click();
  await page.getByRole("button", { name: "Start quick race" }).click();
  await expect(
    page.getByText("3D view unavailable. Driving with the map."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Accelerate" })).toBeEnabled();
});
