import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "./HomePage";
import { writeLastPracticeSetup } from "../practice/persistence";
import { resetSettings, updateSettings } from "../settings/settings";

const originalIntersectionObserver = globalThis.IntersectionObserver;

beforeEach(() => {
  localStorage.clear();
  resetSettings();
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  globalThis.IntersectionObserver = originalIntersectionObserver;
  vi.restoreAllMocks();
});

describe("HomePage", () => {
  it("leads with a primary Quick race action and separates the three start paths", () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    const quick = screen.getByRole("link", { name: "Quick race" });
    expect(quick.getAttribute("href")).toBe("/practice?quick=1&go=1");
    expect(screen.getByRole("heading", { name: "Three ways to start" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Practice" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Play with friends" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Driving school" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Practise solo" }).getAttribute("href"),
    ).toBe("/practice");
    expect(
      screen.getByRole("link", { name: "Race friends" }).getAttribute("href"),
    ).toBe("/play");
    expect(
      screen.getByRole("link", { name: "Driving school" }).getAttribute("href"),
    ).toBe("/school");
    expect(screen.queryByRole("link", { name: "Race last setup" })).toBeNull();
  });

  it("shows a real-renderer gameplay preview that pauses and respects reduced motion", () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    const preview = screen.getByRole("img", { name: /gameplay preview/i });
    expect(preview.getAttribute("src")).toContain("gameplay.gif");
    fireEvent.click(screen.getByRole("button", { name: "Pause preview" }));
    expect(preview.getAttribute("src")).toContain("screenshot-race.png");
    expect(screen.getByRole("button", { name: "Play preview" })).toBeTruthy();

    updateSettings({ motion: "reduce" });
    cleanup();
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Still frame \(reduced motion\)/)).toBeTruthy();
    expect(
      screen.getByRole("img", { name: /gameplay preview/i }).getAttribute("src"),
    ).toContain("screenshot-race.png");
  });

  it("surfaces the remembered last setup for returning players", () => {
    writeLastPracticeSetup({
      mode: "timeTrial",
      trackId: "parkside-v1",
      cupId: "starter-cup",
      rules: {
        laps: 3,
        cpu: 0,
        cpuLevel: "normal",
        items: "off",
        speedClass: "150",
        mirror: false,
        weather: "dry",
        bumping: true,
        itemFrequency: "normal",
      },
      showGhost: true,
      showSplits: true,
    });
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
    const resume = screen.getByRole("link", { name: "Race last setup" });
    expect(resume.getAttribute("href")).toBe("/practice?resume=1");
    expect(
      screen.getByText(/Last setup: Time Trial · Parkside · 3 laps · 150cc/),
    ).toBeTruthy();
  });
});
