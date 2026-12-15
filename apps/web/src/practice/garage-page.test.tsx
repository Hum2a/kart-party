import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GaragePage } from "./GaragePage";
import { recordPersonalStats, recordRecentRace } from "./progression";
import { recordBest } from "./records";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("GaragePage", () => {
  it("lists career totals, win rate, personal bests by class and recent races", () => {
    recordPersonalStats({
      racesFinished: 4,
      racesWon: 3,
      cupsFinished: 1,
      cupsWon: 1,
      chargedDrifts: 12,
      itemHits: 6,
      distanceMetres: 2_450,
      driftTimeMs: 14_500,
    });
    recordBest(
      { trackId: "party-ring-v1", laps: 1, speedClass: "50", mode: "race", cpu: 3 },
      31_200,
      100,
      localStorage,
      [31_200],
    );
    recordBest(
      { trackId: "parkside-v1", laps: 3, speedClass: "150", mode: "timeTrial" },
      88_400,
      200,
      localStorage,
      [30_000, 59_000, 88_400],
    );
    recordRecentRace({
      at: 200,
      trackId: "parkside-v1",
      mode: "timeTrial",
      laps: 3,
      speedClass: "150",
      place: 1,
      racers: 1,
      timeMs: 88_400,
      bestLapMs: 29_000,
      distanceMetres: 1_980,
      driftTimeMs: 8_200,
    });

    render(
      <MemoryRouter>
        <GaragePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Garage & Stats" })).toBeTruthy();
    expect(screen.getByText("75%")).toBeTruthy();
    expect(screen.getByText("2.45 km")).toBeTruthy();
    expect(screen.getByText("14.5s")).toBeTruthy();
    const bestsSection = screen.getByRole("region", { name: "Personal bests" });
    expect(bestsSection.textContent).toMatch(/Party Ring.*Single race.*50cc/);
    expect(bestsSection.textContent).toMatch(/Parkside.*Time Trial.*150cc.*3 laps/);
    const recentSection = screen.getByRole("region", { name: "Recent races" });
    expect(recentSection.textContent).toMatch(/Parkside.*Time Trial.*150cc.*1st/);

    fireEvent.click(within(bestsSection).getByRole("radio", { name: "150cc" }));
    expect(bestsSection.textContent).not.toMatch(/Party Ring.*Single race.*50cc/);
    expect(bestsSection.textContent).toMatch(/Parkside.*Time Trial.*150cc.*3 laps/);
  });

  it("exports stats as JSON and clears local stats after confirmation", () => {
    recordPersonalStats({ racesFinished: 2, racesWon: 1, distanceMetres: 600 });
    recordBest(
      { trackId: "party-ring-v1", laps: 1, speedClass: "50", mode: "timeTrial" },
      28_000,
      10,
    );
    recordRecentRace({
      at: 10,
      trackId: "party-ring-v1",
      mode: "timeTrial",
      laps: 1,
      speedClass: "50",
      place: 1,
      racers: 1,
      timeMs: 28_000,
      distanceMetres: 300,
      driftTimeMs: 1_200,
    });

    const createUrl = vi.fn(() => "blob:stats");
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      value: createUrl,
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeUrl,
      configurable: true,
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(
      <MemoryRouter>
        <GaragePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Export stats (JSON)" }));
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(revokeUrl).toHaveBeenCalledWith("blob:stats");
    expect(screen.getByRole("status").textContent).toContain("Stats exported as JSON.");

    fireEvent.click(screen.getByRole("button", { name: "Clear local stats" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm clear stats" }));
    expect(screen.getByRole("status").textContent).toContain(
      "Cleared local solo stats",
    );
    expect(
      screen.getByText(
        /Finish a practice race or Time Trial to record your first personal best/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/No solo races recorded on this device yet/)).toBeTruthy();
  });
});
