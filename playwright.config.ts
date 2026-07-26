import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4174/VanguardBulwark/",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile-landscape",
      use: {
        ...devices["Pixel 5 landscape"],
        viewport: { width: 851, height: 393 },
      },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:4174/VanguardBulwark/",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
