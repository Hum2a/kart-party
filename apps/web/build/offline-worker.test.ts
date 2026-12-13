import { describe, expect, it, vi } from "vitest";
import { resolve } from "node:path";
import { offlineWorker, offlineWorkerSource } from "./offline-worker";

const origin = "https://kart.example";

function runWorker(version = "abc123") {
  const handlers = new Map<string, (event: object) => void>();
  const currentCache = {
    addAll: vi.fn(async (_requests: Request[]) => {}),
  };
  const self = {
    location: { origin },
    addEventListener: (name: string, handler: (event: object) => void) =>
      handlers.set(name, handler),
    clients: { claim: vi.fn(async () => {}) },
    skipWaiting: vi.fn(async () => {}),
  };
  const caches = {
    open: vi.fn(async () => currentCache),
    keys: vi.fn(async () => ["kart-party-prev", `kart-party-${version}`, "other-app"]),
    delete: vi.fn(async () => true),
    match: vi.fn(async (_request: string | Request) => new Response("cached build")),
  };
  const network = vi.fn(async (_request: Request) => new Response("network build"));
  function absoluteRequest(input: string, init: RequestInit) {
    return new Request(new URL(input, origin), init);
  }
  const initialise = new Function(
    "self",
    "caches",
    "fetch",
    "Request",
    offlineWorkerSource(version, ["/", "/assets/index-1.js"]),
  );
  initialise(self, caches, network, absoluteRequest);
  const waitFor = (event: "install" | "activate") => {
    const waitUntil = vi.fn<(operation: Promise<unknown>) => void>();
    handlers.get(event)!({ waitUntil });
    return waitUntil.mock.calls[0]![0];
  };
  const fetchPage = (path: string, mode = "navigate") => {
    const respondWith = vi.fn<(response: Promise<Response>) => void>();
    const request = { method: "GET", url: new URL(path, origin).href, mode };
    handlers.get("fetch")!({ request, respondWith });
    return respondWith.mock.calls[0]?.[0];
  };
  return { self, caches, currentCache, network, waitFor, fetchPage };
}

describe("offline worker", () => {
  it("precaches fresh files and waits for the current build's tabs before activation", async () => {
    const { self, caches, currentCache, waitFor } = runWorker();
    await waitFor("install");
    expect(
      currentCache.addAll.mock.calls[0]![0].map(({ url, cache }) => [url, cache]),
    ).toEqual([
      [`${origin}/`, "reload"],
      [`${origin}/assets/index-1.js`, "reload"],
    ]);
    expect(self.skipWaiting).not.toHaveBeenCalled();
    expect(caches.delete).not.toHaveBeenCalled();
    await waitFor("activate");
    expect(caches.delete).toHaveBeenCalledExactlyOnceWith("kart-party-prev");
    expect(self.clients.claim).toHaveBeenCalledOnce();
  });

  it("uses the same build for deep links and hashed assets and bypasses the room API", async () => {
    const { caches, network, fetchPage } = runWorker();
    expect(await (await fetchPage("/practice?quick=1"))?.text()).toBe("cached build");
    expect(caches.match).toHaveBeenLastCalledWith("/", {
      cacheName: "kart-party-abc123",
      ignoreVary: true,
    });
    expect(await (await fetchPage("/assets/index-1.js", "cors"))?.text()).toBe(
      "cached build",
    );
    expect(caches.match).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: `${origin}/assets/index-1.js` }),
      { cacheName: "kart-party-abc123", ignoreVary: true },
    );
    expect(fetchPage("/api")).toBeUndefined();
    expect(fetchPage("/api/rooms/ABCD/ws")).toBeUndefined();
    expect(fetchPage("https://elsewhere.example")).toBeUndefined();
    expect(network).not.toHaveBeenCalled();
  });

  it("lists build assets and versions the cache when bytes change at the same path", () => {
    // Tests run from apps/web.
    // Relative to this file, so the test passes from any working folder.
    const publicDir = resolve(import.meta.dirname, "../public");
    const plugin = offlineWorker(publicDir);
    const emitted: { fileName: string; source: string }[] = [];
    const run = (files: Record<string, string>) => {
      const { handler: hook } = plugin.generateBundle as unknown as {
        handler: (
          this: { emitFile: (file: { fileName: string; source: string }) => void },
          options: unknown,
          bundle: Record<string, unknown>,
        ) => void;
      };
      hook.call(
        { emitFile: vi.fn((file) => emitted.push(file)) },
        {},
        Object.fromEntries(
          Object.entries(files).map(([file, source]) => [
            file,
            { type: "asset", source },
          ]),
        ),
      );
      return emitted.at(-1)!;
    };
    const files = {
      "index.html": "<title>Kart Party</title>",
      "assets/index-a.js": "export {}",
      "assets/app.css": "body {}",
      "assets/x.js.map": "{}",
    };
    const first = run(files);
    expect(first.fileName).toBe("sw.js");
    expect(first.source).toContain('"/assets/index-a.js"');
    // Core shell only: non-entry CSS is runtime-cached on first use (#33).
    expect(first.source).not.toContain('"/assets/app.css"');
    expect(first.source).toContain("RUNTIME_LIMIT");
    expect(first.source).toContain('"/manifest.webmanifest"');
    expect(first.source).toContain('"/icons/icon-512.png"');
    expect(first.source).not.toContain("x.js.map");
    expect(first.source).not.toContain('"/index.html"');
    const second = run({ ...files, "index.html": "<title>New Kart Party</title>" });
    const version = (text: string) => /kart-party-([0-9a-f]+)/.exec(text)?.[1];
    expect(version(second.source)).not.toBe(version(first.source));
  });
});
