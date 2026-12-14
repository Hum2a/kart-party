import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(
      JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"))
        .version,
    ),
    __BUILD_COMMIT__: JSON.stringify("test123"),
  },
  test: {
    environment: "jsdom",
    pool: process.platform === "win32" ? "threads" : "forks",
    maxWorkers: process.platform === "win32" ? 1 : 2,
    execArgv:
      Number(process.versions.node.split(".")[0]) >= 25 ? ["--no-webstorage"] : [],
    css: true,
    setupFiles: ["./test/setup.ts"],
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "build/**/*.test.ts"],
    sequence: { concurrent: false },
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text", "json-summary", "html"],
      thresholds: { statements: 71, branches: 64, functions: 65, lines: 72 },
    },
  },
});
