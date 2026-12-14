import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { PrivacyPage } from "./PrivacyPage";

describe("PrivacyPage", () => {
  it("states the decision plainly: no accounts, local data, aggregate counting", () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Privacy" })).toBeTruthy();
    expect(screen.getAllByText(/no accounts/i)[0]).toBeTruthy();
    expect(screen.getByText(/six hours/i)).toBeTruthy();
    expect(screen.getAllByText(/aggregate/i)[0]).toBeTruthy();
    expect(screen.getByText(/no children’s data/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: "GitHub" }).getAttribute("href")).toBe(
      "https://github.com/Hum2a/kart-party/issues",
    );
    // No personal email address is published as the contact route (#121).
    expect(document.body.textContent).not.toMatch(/[\w.]+@[\w.]+\.\w+/);
  });
});
