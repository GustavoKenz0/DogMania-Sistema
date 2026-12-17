import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("fundação: layout, rotas diretas e acessibilidade", () => {
  test("a página inicial abre com as regiões principais", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Dogmania/);
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
  });

  test("rota direta desconhecida mostra página não encontrada", async ({ page }) => {
    await page.goto("/qualquer/coisa");
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    await page.getByRole("link", { name: "Voltar para a página inicial" }).click();
    await expect(page).toHaveURL("/");
  });

  test("atalho de teclado leva ao conteúdo", async ({ page, isMobile }) => {
    test.skip(isMobile, "atalho de teclado não se aplica a toque");
    await page.goto("/");
    // O React desenha a página depois do evento load: em ~5% das cargas o Tab chegava com
    // #raiz ainda vazio. Espera a página aparecer, como faria quem está usando o teclado.
    await expect(page.getByRole("banner")).toBeVisible();
    await page.keyboard.press("Tab");
    const atalho = page.getByRole("link", { name: "Pular para o conteúdo" });
    await expect(atalho).toBeFocused();
    await expect(atalho).toBeInViewport();
  });

  test("sem violações de acessibilidade WCAG A/AA", async ({ page }) => {
    await page.goto("/");
    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);
  });
});
