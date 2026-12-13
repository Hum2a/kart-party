import { describe, expect, it } from "vitest";
import { createRoom } from "./rooms";

describe("createRoom", () => {
  it("shows a friendly message when room creation is rate-limited", async () => {
    const fetcher = async () =>
      new Response(JSON.stringify({ error: "rate-limited" }), {
        status: 429,
        headers: { "Retry-After": "180", "Content-Type": "application/json" },
      });
    const result = await createRoom(fetcher as typeof fetch);
    expect(result).toEqual({
      ok: false,
      message:
        "Lots of rooms have been created just now. Try again in about 3 minutes.",
    });
  });
});
