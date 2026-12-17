import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/** Política de privacidade (RNF-17, RNF-18). API simulada por interceptação, no formato do contrato v0. */
const ROTA = "/politica-de-privacidade";

const LOJA = {
  nome: "Dogmania Pet Shop",
  endereco: "Av. Exemplo, 100",
  cidade: "Maringá",
  uf: "PR",
  cep: "87000-000",
  telefones: ["(44) 3000-0000"],
  whatsapp: "5544999990000",
  link_whatsapp: "https://wa.me/5544999990000",
  instagram: "@dogmania",
  link_instagram: "https://www.instagram.com/dogmania",
  horarios: [],
  observacao_horarios: null,
};

type EstadoLoja = "carregando" | "falha" | "sucesso";

async function simularApi(page: Page, loja: EstadoLoja = "sucesso") {
  await page.route("**/api/categorias", (rota) => rota.fulfill({ json: [] }));
  await page.route("**/api/destaques", (rota) => rota.fulfill({ json: [] }));
  await page.route(/\/api\/produtos(\?.*)?$/, (rota) =>
    rota.fulfill({ json: { itens: [], pagina: 1, tamanho: 12, total: 0, total_paginas: 0 } }),
  );
  await page.route(/\/api\/produtos\/[^?]+/, (rota) =>
    rota.fulfill({ status: 404, json: { codigo: "nao_encontrado", mensagem: "Não encontrado.", campos: [] } }),
  );
  await page.route("**/api/loja", async (rota) => {
    if (loja === "carregando") return; // Sem resposta: o rodapé fica carregando.
    if (loja === "falha") await rota.fulfill({ status: 503, json: { codigo: "x", mensagem: "x", campos: [] } });
    else await rota.fulfill({ json: LOJA });
  });
}

const linkNoRodape = (page: Page) =>
  page.getByRole("contentinfo").getByRole("link", { name: "Política de privacidade" });
const titulo = (page: Page) => page.getByRole("heading", { level: 1, name: "Política de privacidade" });

const TEXTO_DO_ESTADO: Record<EstadoLoja, RegExp> = {
  carregando: /Carregando os contatos da loja/,
  falha: /Não foi possível carregar os contatos da loja/,
  sucesso: /CEP 87000-000/,
};

test.describe("política de privacidade", () => {
  for (const estado of ["carregando", "falha", "sucesso"] as const) {
    test(`o link do rodapé abre a página com os dados da loja em "${estado}"`, async ({ page }) => {
      await simularApi(page, estado);
      await page.goto("/");
      await expect(page.getByRole("contentinfo").getByText(TEXTO_DO_ESTADO[estado])).toBeVisible();
      await linkNoRodape(page).click();
      await expect(page).toHaveURL(ROTA);
      await expect(titulo(page)).toBeInViewport();
      await expect(titulo(page)).toBeFocused();
    });
  }

  test("abre e recarrega pelo endereço direto", async ({ page }) => {
    await simularApi(page);
    await page.goto(ROTA);
    await expect(titulo(page)).toBeVisible();
    await expect(page).toHaveTitle("Política de privacidade — Dogmania Pet Shop");
    await page.reload();
    await expect(titulo(page)).toBeVisible();
  });

  test("o link do rodapé funciona pelo teclado", async ({ page, isMobile }) => {
    test.skip(isMobile, "navegação por teclado é verificada no computador");
    await simularApi(page);
    await page.goto("/endereco-desconhecido");
    await expect(page.getByRole("contentinfo").getByText(TEXTO_DO_ESTADO.sucesso)).toBeVisible();
    const link = linkNoRodape(page);
    for (let i = 0; i < 40 && !(await link.evaluate((el) => el.matches(":focus"))); i += 1) {
      await page.keyboard.press("Tab");
    }
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(ROTA);
    await expect(titulo(page)).toBeFocused();
    await expect(titulo(page)).toBeInViewport();
  });

  test("o aviso de versão preliminar leva às pendências pelo teclado", async ({ page }) => {
    await simularApi(page);
    await page.goto(ROTA);
    await page.getByRole("link", { name: "fim desta página" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "O que a loja ainda precisa definir" })).toBeFocused();
    await expect(page.getByRole("heading", { name: "O que a loja ainda precisa definir" })).toBeInViewport();
  });

  test("sem violações WCAG A/AA e com alvo de toque de 44 px", async ({ page }) => {
    await simularApi(page);
    await page.goto(ROTA);
    await expect(page.getByRole("contentinfo").getByText(TEXTO_DO_ESTADO.sucesso)).toBeVisible();
    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);
    expect((await linkNoRodape(page).boundingBox())?.height).toBeGreaterThanOrEqual(44);
  });

  test("cabe em 320 px sem rolagem lateral", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await simularApi(page);
    await page.goto(ROTA);
    await expect(titulo(page)).toBeVisible();
    await expect(page.getByRole("contentinfo").getByText(TEXTO_DO_ESTADO.sucesso)).toBeVisible();
    // O body usa overflow-x: clip, que esconderia o estouro: confere a largura do conteúdo de cada região.
    for (const regiao of ["main", "contentinfo"] as const) {
      const sobra = await page.getByRole(regiao).evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(sobra, regiao).toBeLessThanOrEqual(0);
    }
  });

  test("a navegação pública não grava cookie nem armazenamento, como o texto afirma", async ({ page, context }) => {
    await simularApi(page);
    for (const [endereco, conteudo] of [
      ["/", "Dogmania Pet Shop"],
      ["/catalogo", /./],
      ["/produto/00000000-0000-4000-8000-000000000001", "Produto não encontrado"],
    ] as const) {
      await page.goto(endereco);
      await expect(page.getByRole("main").getByRole("heading", { name: conteudo }).first()).toBeVisible();
    }
    await linkNoRodape(page).click();
    await expect(titulo(page)).toBeVisible();
    expect(await context.cookies()).toEqual([]);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  });
});
