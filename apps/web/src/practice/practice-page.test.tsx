import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import type { KartRaceView } from "@kart-party/game";
import { PracticePage } from "./PracticePage";
import { writeLastPracticeSetup } from "./persistence";

vi.mock("../race/RaceView", () => ({
  RaceView: ({ race }: { race: KartRaceView }) => (
    <output aria-label="Test race">
      {race.trackId} · {race.laps ?? 1} laps · {race.participantCount} racers ·{" "}
      {race.speedClass ?? "100"}cc
    </output>
  ),
}));

beforeEach(() => localStorage.clear());

it("starts a 50cc, one-lap race through the quick practice route", () => {
  render(
    <MemoryRouter initialEntries={["/practice?quick=1"]}>
      <PracticePage />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Start quick race" }));
  expect(screen.getByLabelText("Test race").textContent).toContain(
    "party-ring-v1 · 1 laps · 4 racers · 50cc",
  );
});

it("gives Time Trial its own mode without exposing opponent or item settings", () => {
  render(
    <MemoryRouter>
      <PracticePage />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("radio", { name: "Time Trial" }));
  expect(screen.queryByRole("group", { name: "CPU racers" })).toBeNull();
  expect(screen.queryByRole("group", { name: "Items" })).toBeNull();
  expect(screen.getByRole("checkbox", { name: "Show ghost kart" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Start time trial" }));
  expect(screen.getByLabelText("Test race").textContent).toContain(
    "party-ring-v1 · 3 laps · 1 racers · 100cc",
  );
});

it("starts a quick race immediately when go=1 is requested", () => {
  render(
    <MemoryRouter initialEntries={["/practice?quick=1&go=1"]}>
      <PracticePage />
    </MemoryRouter>,
  );
  expect(screen.getByLabelText("Test race").textContent).toContain(
    "party-ring-v1 · 1 laps · 4 racers · 50cc",
  );
});

it("launches the remembered last setup when resume=1 is requested", () => {
  writeLastPracticeSetup({
    mode: "race",
    trackId: "parkside-v1",
    cupId: "starter-cup",
    rules: {
      laps: 2,
      cpu: 4,
      cpuLevel: "normal",
      items: "classic",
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
    <MemoryRouter initialEntries={["/practice?resume=1"]}>
      <PracticePage />
    </MemoryRouter>,
  );
  expect(screen.getByLabelText("Test race").textContent).toContain(
    "parkside-v1 · 2 laps · 5 racers · 150cc",
  );
});
