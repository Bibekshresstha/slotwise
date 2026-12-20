import { defineConfig, devices } from "@playwright/test";

const PORT = 3103;
// Set E2E_BASE_URL to test a deployed site instead of a local production build.
const remote = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: remote ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] } },
    {
      name: "desktop-chrome",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1366, height: 900 },
      },
    },
  ],
  webServer: remote
    ? undefined
    : {
        // Production build served by the production server, backed by an in-memory replica set.
        command: "node --import tsx scripts/e2e-server.ts",
        url: `http://localhost:${PORT}/api/health`,
        reuseExistingServer: false,
        timeout: 180_000,
        stdout: "pipe",
      },
});
