import { createServer } from "node:http";
import { once } from "node:events";
import { expect, test } from "@playwright/test";
import { offlineWorkerSource } from "../../apps/web/build/offline-worker";

test("a new offline cache waits for existing tabs and their old lazy code", async ({
  browser,
}) => {
  let build = "a";
  const activated = new Set<string>();
  const server = createServer((request, response) => {
    if (request.url === "/sw.js") {
      response.setHeader("Content-Type", "text/javascript");
      response.setHeader("Cache-Control", "no-store");
      response.end(
        offlineWorkerSource(build, ["/", `/assets/scene-${build}.js`]) +
          `self.addEventListener("activate", (event) => {
            event.waitUntil(fetch("/activated/${build}"));
          });`,
      );
    } else if (request.url === `/assets/scene-${build}.js`) {
      response.setHeader("Content-Type", "text/javascript");
      response.end(`export const version = "${build}";`);
    } else if (request.url?.startsWith("/activated/")) {
      activated.add(request.url);
      response.end("ok");
    } else if (request.url === "/") {
      response.setHeader("Content-Type", "text/html");
      response.setHeader("Cache-Control", "no-store");
      response.end(`<!doctype html><h1>Build ${build}</h1>
        <script>navigator.serviceWorker.register("/sw.js")</script>`);
    } else {
      response.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Expected an HTTP port.");
  const base = `http://127.0.0.1:${address.port}`;
  const context = await browser.newContext({ serviceWorkers: "allow" });
  try {
    const old = await context.newPage();
    await old.goto(base);
    await old.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await expect(old.getByRole("heading", { name: "Build a" })).toBeVisible();
    const other = await context.newPage();
    await other.goto(base);

    build = "b";
    await old.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
    await old.waitForFunction(async () =>
      Boolean((await navigator.serviceWorker.ready).waiting),
    );
    expect(activated.has("/activated/b")).toBe(false);
    expect((await old.request.get(`${base}/assets/scene-a.js`)).status()).toBe(404);

    // The old tab's import succeeds even though the server no longer has that chunk.
    expect(
      await old.evaluate(async () => (await import("/assets/scene-a.js")).version),
    ).toBe("a");
    await other.reload();
    await expect(other.getByRole("heading", { name: "Build a" })).toBeVisible();
    await old.close();
    expect(activated.has("/activated/b")).toBe(false);
    await other.close();

    await expect.poll(() => activated.has("/activated/b")).toBe(true);
    const current = await context.newPage();
    await current.goto(base);
    await expect(current.getByRole("heading", { name: "Build b" })).toBeVisible();
    await current.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    expect(await current.evaluate(() => caches.keys())).toEqual(["kart-party-b"]);
  } finally {
    await context.close();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
