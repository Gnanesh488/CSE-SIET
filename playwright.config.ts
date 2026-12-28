import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL: "http://127.0.0.1:3000", browserName: "chromium", launchOptions: process.env.SIET_TEST_CHROMIUM_PATH ? { executablePath: process.env.SIET_TEST_CHROMIUM_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"] } : {} },
  webServer: { command: "npm run dev", url: "http://127.0.0.1:3000/api/v1/health", reuseExistingServer: false, timeout: 120000 },
});
