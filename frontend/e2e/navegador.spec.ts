import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";

/**
 * Prova de qual navegador a regressão abriu (Lote 4: Edge, Chrome e Brave). Só roda com
 * PLAYWRIGHT_NAVEGADOR definido; Chromium genérico nunca conta como Chrome ou Brave.
 * - Edge e Chrome: a versão informada pelo navegador é a pasta de versão ao lado do executável.
 * - Brave: informa a versão do Chromium, então a prova é `navigator.brave`, que só ele expõe.
 */
const pedido = process.env.PLAYWRIGHT_NAVEGADOR;

test.describe("navegador da regressão", () => {
  test.skip(!pedido, "PLAYWRIGHT_NAVEGADOR não definido");

  test("o executável aberto é o navegador pedido", async ({ browser, page }, info) => {
    const executavel = String(info.project.use.launchOptions?.executablePath ?? "");
    const versao = browser.version();
    await page.goto("/");
    const brave = await page.evaluate(() => "brave" in navigator);
    const viewport = page.viewportSize();
    info.annotations.push({
      type: "navegador",
      description: `${pedido} ${versao} · ${executavel} · ${viewport?.width}x${viewport?.height}`,
    });
    expect(executavel, "precisa usar o executável instalado").not.toBe("");
    if (pedido === "brave") {
      expect(executavel).toMatch(/brave\.exe$/i);
      expect(brave, "navigator.brave existe só no Brave").toBe(true);
    } else {
      expect(executavel).toMatch(pedido === "edge" ? /msedge\.exe$/i : /chrome\.exe$/i);
      expect(brave).toBe(false);
      expect(existsSync(join(dirname(executavel), versao)), `pasta ${versao} ao lado do executável`).toBe(true);
    }
  });
});
