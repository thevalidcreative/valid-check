import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { urlFor } from "./tests/databases";

// Use a browser that's already on the machine when there is one.
const installed = "/opt/pw-browsers/chromium";
const server = (port: number, database: string) => ({
  command: `npx next start -p ${port}`,
  // A page that needs no database: Playwright starts servers before globalSetup creates it.
  url: `http://localhost:${port}/terms`,
  reuseExistingServer: false,
  env: { DATABASE_URL: urlFor(database), JWT_SECRET: "only-for-browser-tests", APP_URL: `http://localhost:${port}`, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", RESEND_API_KEY: "" },
});

/** Runs against the production build: `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/setup.ts",
  timeout: 45_000,
  fullyParallel: true,
  workers: "75%",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3100",
    screenshot: "only-on-failure",
    launchOptions: existsSync(installed) ? { executablePath: installed } : {},
  },
  webServer: [server(3100, "validcheck_e2e"), server(3101, "validcheck_basic")],
});
