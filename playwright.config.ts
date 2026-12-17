import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 12_000,
    toHaveScreenshot: { animations: "disabled", caret: "hide" },
  },
  // Baselines are rendered in Linux CI and stored without a platform suffix.
  // Update them only in a PR carrying the update-screenshots label.
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}-{projectName}{ext}",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:4189",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    serviceWorkers: "block",
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
  projects: [
    {
      name: "desktop-chromium",
      testIgnore: /mobile-visual\.spec\.ts/,
    },
    {
      name: "mobile-iphone",
      testMatch: /mobile-visual\.spec\.ts/,
      use: {
        ...devices["iPhone 14"],
        browserName: "chromium",
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "mobile-pixel",
      testMatch: /mobile-visual\.spec\.ts/,
      use: {
        ...devices["Pixel 7"],
        browserName: "chromium",
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command:
      "npm exec --workspace @kart-party/web -- vite preview --port 4189 --strictPort",
    url: "http://localhost:4189/api/health",
    timeout: 60_000,
  },
});
