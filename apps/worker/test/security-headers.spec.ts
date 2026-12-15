import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { securityHeaders } from "../src/security-headers.ts";

describe("security headers", () => {
  it("sets the baseline headers on API responses", async () => {
    const response = await SELF.fetch("https://kart.test/api/health");
    expect(response.status).toBe(200);
    for (const [name, value] of securityHeaders) {
      expect(response.headers.get(name)).toBe(value);
    }
    expect(response.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
    expect(response.headers.get("content-security-policy")).not.toContain(
      "report-only",
    );
  });
});
