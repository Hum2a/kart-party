import path from "node:path";
import { fileURLToPath } from "node:url";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: path.join(here, "wrangler.jsonc") },
    }),
  ],
  test: {
    include: ["test/**/*.spec.ts"],
    hookTimeout: 60_000,
    testTimeout: 30_000,
    fileParallelism: false,
    coverage: {
      // workerd does not support native V8 coverage.
      provider: "istanbul",
      include: ["src/**/*.ts"],
      reporter: ["text", "json-summary", "html"],
      thresholds: { statements: 85, branches: 77, functions: 88, lines: 88 },
    },
  },
});
