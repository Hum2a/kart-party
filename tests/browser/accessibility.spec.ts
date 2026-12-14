import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import baseline from "./accessibility-baseline.json" with { type: "json" };

type Finding = { rule: string; target: string };

async function audit(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const findings: Finding[] = violations
    .flatMap(({ id, nodes }) =>
      nodes.map(({ target }) => ({ rule: id, target: JSON.stringify(target) })),
    )
    .sort((a, b) => a.rule.localeCompare(b.rule) || a.target.localeCompare(b.target));
  const known = (baseline as Record<string, Finding[]>)[screen] ?? [];
  // Exact nodes, not entire rules. A fix should remove its baseline entry.
  expect(findings, `Axe violations on ${screen}`).toEqual(known);
}

for (const [path, heading] of [
  ["/", "Kart Party"],
  ["/practice", "Practice"],
  ["/play", "Race friends"],
  ["/settings", "Settings"],
  ["/whats-new", "What’s new"],
  ["/help", "Help"],
  ["/privacy", "Privacy"],
  ["/r/AAAA", "This room has closed"],
  ["/not-a-route", "Wrong turn"],
]) {
  test(`accessibility: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    await audit(page, path);
  });
}

async function useMap(page: Page) {
  const toMap = page.getByRole("button", { name: "Use lightweight map" });
  const to3D = page.getByRole("button", { name: "Use 3D driving view" });
  await expect(toMap.or(to3D)).toBeVisible();
  if (await toMap.isVisible()) await toMap.click();
  await expect(to3D).toBeVisible();
}

test("accessibility: driving school", async ({ page }) => {
  await page.goto("/school");
  await expect(page.getByText(/^Driving school · Step 1/)).toBeVisible();
  await useMap(page);
  await audit(page, "/school");
});

test("accessibility: practice pause dialog", async ({ page }) => {
  await page.goto("/practice?quick=1");
  await page.getByRole("button", { name: "Start quick race" }).click();
  await useMap(page);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Paused" })).toBeVisible();
  await audit(page, "practice pause");
});

async function openLobby(page: Page) {
  await page.goto("/play");
  await page.getByRole("textbox", { name: "Your name" }).fill("Accessibility tester");
  await page.getByRole("button", { name: "Create a room" }).click();
  await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
  await expect(page.getByRole("button", { name: "Start race" })).toBeEnabled();
}

test("accessibility: online lobby", async ({ page }) => {
  await openLobby(page);
  await audit(page, "online lobby");
});

test("accessibility: online results", async ({ page }) => {
  await openLobby(page);
  const cpu = page.getByRole("group", { name: "CPU racers", exact: true });
  await cpu.getByText("0", { exact: true }).click();
  await expect(cpu.getByRole("radio", { name: "0", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Start race" }).click();
  await expect(page.getByRole("region", { name: "Race", exact: true })).toBeVisible();
  await useMap(page);
  await page.getByRole("button", { name: "Controls", exact: true }).click();
  await page.getByRole("button", { name: "Retire from this race…" }).click();
  await page.getByRole("button", { name: "Retire", exact: true }).click();
  await expect(page.getByRole("list", { name: "Race results" })).toBeVisible();
  await audit(page, "online results");
});
