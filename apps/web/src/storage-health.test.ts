import { afterEach, describe, expect, it } from "vitest";
import {
  checkStorage,
  clearStoredData,
  resetStorageHealthForTests,
  storageHealth,
  storedSummary,
} from "./storage-health";

afterEach(() => {
  localStorage.clear();
  resetStorageHealthForTests();
});

describe("storage health", () => {
  it("passes when storage works and leaves no probe behind", () => {
    expect(checkStorage(localStorage)).toBe("ok");
    expect(localStorage.getItem("kart-party:storage-probe")).toBeNull();
  });

  it("reports blocked when setItem throws (private browsing / full quota)", () => {
    const throwing = {
      setItem() {
        throw new DOMException("quota", "QuotaExceededError");
      },
      removeItem() {},
    };
    expect(checkStorage(throwing)).toBe("blocked");
    expect(checkStorage(null)).toBe("blocked");
  });

  it("summarises and clears only Kart Party keys", () => {
    localStorage.setItem("kart-party-settings", "{}");
    localStorage.setItem("kart-party:bests", "{}");
    localStorage.setItem("someone-elses-key", "keep me");
    const summary = storedSummary(localStorage);
    expect(summary.map((i) => i.label).sort()).toEqual(["Best times", "Settings"]);
    expect(clearStoredData(localStorage)).toBe(2);
    expect(localStorage.getItem("someone-elses-key")).toBe("keep me");
    expect(storedSummary(localStorage)).toEqual([]);
  });

  it("caches the start-up probe", () => {
    expect(storageHealth()).toBe("ok");
    expect(storageHealth()).toBe("ok");
  });
});
