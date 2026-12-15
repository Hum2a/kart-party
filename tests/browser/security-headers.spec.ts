import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

const headerChecks: Array<[string, RegExp]> = [
  ["content-security-policy", /default-src 'self'/],
  ["content-security-policy", /frame-ancestors 'none'/],
  ["content-security-policy", /worker-src 'self'/],
  ["content-security-policy", /connect-src 'self'/],
  ["strict-transport-security", /max-age=15552000/],
  ["x-content-type-options", /nosniff/],
  ["referrer-policy", /strict-origin-when-cross-origin/],
  ["permissions-policy", /camera=\(\)/],
  ["x-frame-options", /DENY/],
];

function expectHeaders(headers: { get(name: string): string | null }) {
  for (const [name, pattern] of headerChecks) {
    expect(headers.get(name) ?? "", name).toMatch(pattern);
  }
  expect(headers.get("content-security-policy") ?? "").not.toContain("report-only");
}

async function watchViolations(page: Page) {
  await page.addInitScript(() => {
    const record = (event: SecurityPolicyViolationEvent) => {
      const list = ((window as unknown as { __csp?: string[] }).__csp ??= []);
      list.push(`${event.violatedDirective} ${event.blockedURI} ${event.sourceFile}`);
    };
    document.addEventListener("securitypolicyviolation", record);
  });
}

async function violations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
}

test("the shell, an asset and the API send security headers", async ({ request }) => {
  const home = await request.get("/");
  expect(home.status()).toBe(200);
  expect(home.headers()["content-type"]).toContain("text/html");
  expectHeaders(new Headers(home.headers()));

  const health = await request.get("/api/health");
  expect(health.ok()).toBeTruthy();
  expectHeaders(new Headers(health.headers()));

  const icon = await request.get("/favicon.svg");
  expect(icon.ok()).toBeTruthy();
  expectHeaders(new Headers(icon.headers()));

  for (const [name] of headerChecks) {
    expect(home.headers()[name]).toBe(health.headers()[name]);
    expect(icon.headers()[name]).toBe(health.headers()[name]);
  }
});

test("a practice race, the offline worker and an online room log no CSP violations", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  await watchViolations(page);
  await page.goto("/");
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
  expect(await violations(page)).toEqual([]);

  await page.getByRole("link", { name: "Quick practice" }).click();
  await page.getByRole("button", { name: "Start quick race" }).click();
  await expect(page.getByRole("region", { name: "Race", exact: true })).toBeVisible();
  const map = page.getByRole("button", { name: "Use lightweight map" });
  if (await map.isVisible()) await map.click();
  await expect(page.getByRole("slider", { name: "Steering" })).toBeEnabled();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(500);
  await page.keyboard.up("ArrowUp");
  expect(await violations(page)).toEqual([]);

  await page.goto("/");
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "Kart Party", exact: true }),
  ).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await context.setOffline(false);
  await page.reload({ waitUntil: "domcontentloaded" });

  await page.getByRole("link", { name: "Race friends" }).click();
  await page.getByRole("textbox", { name: "Your name" }).fill("Header");
  await page.getByRole("button", { name: "Create a room" }).click();
  await expect(page).toHaveURL(/\/r\/[A-Z]{4}$/);
  await page.getByRole("button", { name: "Invite friends" }).click();
  await expect(page.getByRole("img", { name: /QR code for room/ })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});
