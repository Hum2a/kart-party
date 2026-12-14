import { describe, expect, it } from "vitest";
import { analyticsToken, installAnalytics } from "../analytics";
import { browserFamily, feedbackUrl } from "./feedback";
import { reportClientError, resetErrorReports } from "./error-report";

describe("feedback link", () => {
  it("carries only version, commit, browser family and graphics tier", () => {
    const url = new URL(
      feedbackUrl({
        version: "0.2.0",
        commit: "abc1234",
        userAgent: "Mozilla/5.0 Chrome/140.0 Safari/537.36",
        graphics: "low",
      }),
    );
    expect(url.origin + url.pathname).toBe(
      "https://github.com/Hum2a/kart-party/issues/new",
    );
    const body = url.searchParams.get("body") ?? "";
    expect(body).toContain("Kart Party 0.2.0 (build abc1234)");
    expect(body).toContain("Browser: Chrome");
    expect(body).toContain("Graphics: low");
    expect(body).not.toContain("Mozilla");
  });

  it("names browser families coarsely", () => {
    expect(browserFamily("Mozilla Firefox/140")).toBe("Firefox");
    expect(browserFamily("Mozilla Safari/605")).toBe("Safari");
    expect(browserFamily("something else")).toBe("Other browser");
  });
});

describe("analytics gate", () => {
  it("loads nothing without a configured token", () => {
    expect(analyticsToken(undefined)).toBeUndefined();
    expect(analyticsToken("not a token!")).toBeUndefined();
    expect(installAnalytics(undefined)).toBe(false);
    expect(document.querySelector("script[data-cf-beacon]")).toBeNull();
  });

  it("installs the Cloudflare beacon once a token is configured", () => {
    expect(installAnalytics("token-1234567890abcd")).toBe(true);
    const script = document.querySelector("script[data-cf-beacon]");
    expect(script?.getAttribute("src")).toContain("cloudflareinsights.com");
    expect(script?.getAttribute("data-cf-beacon")).toContain("token-1234567890abcd");
    script?.remove();
  });
});

describe("anonymous error counting", () => {
  it("sends version and kind only, once per kind", async () => {
    resetErrorReports();
    const calls: { url: string; body: string }[] = [];
    const fetcher = async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      return new Response(null, { status: 204 });
    };
    reportClientError("render", fetcher as typeof fetch);
    reportClientError("render", fetcher as typeof fetch);
    reportClientError("chunk", fetcher as typeof fetch);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toBe("/api/errors");
    const sent = JSON.parse(calls[0]!.body) as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(["kind", "version"]);
    expect(sent.kind).toBe("render");
  });
});
