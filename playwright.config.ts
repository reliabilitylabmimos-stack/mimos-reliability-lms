import "dotenv/config"; // CRON_SECRET for the cron route test (local .env only)
import { defineConfig, devices } from "@playwright/test";

// Tests never send real e-mail: the server under test and the setup script inherit an
// empty SMTP_HOST (an existing variable is not overwritten by .env), so e-mails are only recorded.
process.env.SMTP_HOST = "";

// Runs against a local production build and the local database (see README).
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "tablet", use: { ...devices["Galaxy Tab S4"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npx next start -p 3100",
        url: "http://localhost:3100/login",
        reuseExistingServer: false,
        timeout: 120_000,
      },
});
