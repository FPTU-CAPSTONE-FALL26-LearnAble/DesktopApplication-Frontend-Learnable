import { defineConfig } from "@playwright/test";

/**
 * Tier 1 accessibility suite: drives the built Electron app (out/, built with `--mode e2e`).
 * One app per worker; tests move between screens with the hash router.
 * Run with `npm run test:a11y` (builds first) or `npm run test:a11y:run` (reuses out/).
 */
export default defineConfig({
  testDir: "./a11y",
  outputDir: "../audit-output/test-results",
  // One Electron app at a time: each holds the window focus that keyboard tests rely on.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 5_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ["list"],
    ["html", { outputFolder: "../audit-output/report", open: "never" }],
    ["json", { outputFile: "../audit-output/results.json" }],
  ],
  use: {
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
