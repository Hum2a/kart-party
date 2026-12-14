import { describe, expect, it } from "vitest";
import { checkNickname, normaliseNickname, uniqueNickname } from "../src/nickname.ts";
import { nicknameSchema } from "../src/protocol.ts";

describe("nickname safety", () => {
  it("allows ordinary names", () => {
    for (const name of ["Ada", "Kart Kid", "Zoë", "Racer-7", "Müller"])
      expect(checkNickname(name).ok, name).toBe(true);
  });

  it("rejects blocklisted words however they are dressed up", () => {
    for (const name of [
      "fuck",
      "F u c k",
      "fück",
      "sh1t",
      "5h1t",
      "b1tch",
      "аdmin", // Cyrillic а
      "ADMIN",
      "xXofficialXx",
      "fuuuck",
      "arsehole",
      "motherfucker",
      "gr00mer",
    ])
      expect(checkNickname(name).ok, name).toBe(false);
  });

  it("rejects zero-width and bidi characters", () => {
    expect(checkNickname("Ada\u200b").ok).toBe(false);
    expect(checkNickname("\u202eAda").ok).toBe(false);
    expect(checkNickname("A\ufeffda").ok).toBe(false);
  });

  it("gives the polite message through the shared schema", () => {
    const parsed = nicknameSchema.safeParse("sh1t");
    expect(parsed.success).toBe(false);
    if (!parsed.success)
      expect(parsed.error.issues[0]?.message).toContain("different name");
  });

  it("suffixes duplicates, comparing normalised forms", () => {
    expect(uniqueNickname("Ada", [])).toBe("Ada");
    expect(uniqueNickname("Ada", ["Ada"])).toBe("Ada 2");
    expect(uniqueNickname("ADA", ["Ada"])).toBe("ADA 2");
    expect(uniqueNickname("Ada", ["Ada", "Ada 2"])).toBe("Ada 3");
    expect(uniqueNickname("Longname Racer X", ["Longname Racer X"])).toHaveLength(16);
  });

  it("normalises spacing, leetspeak and accents", () => {
    expect(normaliseNickname("F ü c k")).toBe("fuck");
    expect(normaliseNickname("R4c3r")).toBe("racer");
  });
});
