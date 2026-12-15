import { defineConfig, devices } from "@playwright/test";

/**
 * E2E e regressão (qa-sdet). Celular e tablet primeiro (RN-41). Chrome, Edge e Brave usam o
 * mesmo motor Chromium; o Lote 4 acrescenta o canal "msedge" na regressão final.
 * Fora do CI, PLAYWRIGHT_CHROMIUM_PATH aponta para um Chromium já instalado, se preciso.
 */
const executavel = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const chromium = {
  browserName: "chromium" as const,
  launchOptions: executavel ? { executablePath: executavel } : {},
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    trace: "off",
  },
  projects: [
    {
      name: "celular",
      use: { ...devices["Pixel 7"], ...chromium },
    },
    {
      name: "tablet",
      use: {
        ...chromium,
        viewport: { width: 820, height: 1180 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
    {
      name: "computador",
      use: { ...devices["Desktop Chrome"], ...chromium },
    },
  ],
  webServer: {
    command: "npm run build && npm run preview",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
