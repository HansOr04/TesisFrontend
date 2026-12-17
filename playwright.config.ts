import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e/flujos",
  testMatch: "**/*.e2e.ts",
  outputDir: "./reports/e2e/artefactos",
  fullyParallel: false,
  workers: 4,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "./reports/e2e/html", open: "never" }],
    ["json", { outputFile: "./reports/e2e/resultados.json" }],
  ],
  use: {
    baseURL: process.env.E2E_URL ?? "http://localhost:5273",
    locale: "es-EC",
    timezoneId: "America/Guayaquil",
    viewport: { width: 1440, height: 900 },
    screenshot: "off",
    trace: "retain-on-failure",
    acceptDownloads: true,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        launchOptions: {
          args: ["--host-resolver-rules=MAP accounts.google.com 127.0.0.1"],
        },
      },
    },
  ],
});
