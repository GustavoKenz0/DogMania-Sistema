import { defineConfig, devices } from "@playwright/test";

/**
 * E2E e regressão (qa-sdet). Celular e tablet primeiro (RN-41). Edge, Chrome e Brave rodam com o
 * executável instalado (PLAYWRIGHT_NAVEGADOR), nunca com o Chromium do Playwright no lugar deles.
 * Fora do CI, PLAYWRIGHT_CHROMIUM_PATH aponta para um Chromium já instalado, se preciso.
 */
/**
 * Navegador real da regressão: PLAYWRIGHT_NAVEGADOR=edge|chrome|brave usa o executável instalado
 * (nunca o Chromium do Playwright no lugar dele). e2e/navegador.spec.ts confere qual abriu.
 * Caminhos padrão do Windows; PLAYWRIGHT_CHROMIUM_PATH tem prioridade.
 */
export const EXECUTAVEIS = {
  edge: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  chrome: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  brave: "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
} as const;
const navegador = process.env.PLAYWRIGHT_NAVEGADOR as keyof typeof EXECUTAVEIS | undefined;
if (navegador && !(navegador in EXECUTAVEIS)) {
  throw new Error(`PLAYWRIGHT_NAVEGADOR inválido: ${navegador} (use edge, chrome ou brave)`);
}
const executavel =
  process.env.PLAYWRIGHT_CHROMIUM_PATH ?? (navegador ? EXECUTAVEIS[navegador] : undefined);
const chromium = {
  browserName: "chromium" as const,
  launchOptions: executavel ? { executablePath: executavel } : {},
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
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
