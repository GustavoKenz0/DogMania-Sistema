import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";

/**
 * F04, F05 e F06 pela tela (caixa preta, Lote 1B). A API é simulada por interceptação: as
 * regras do servidor (só À venda, RN-12, 404 sem dados) estão em backend/tests/contract/test_api_catalogo.py.
 */
const CAES = "11111111-1111-4111-8111-111111111111";
const GATOS = "22222222-2222-4222-8222-222222222222";
const RACAO = "33333333-3333-4333-8333-333333333333";

const LOJA = {
  nome: "Dogmania Pet Shop",
  endereco: "Av. Humaitá, 299 — Maringá/PR",
  cidade: "Maringá",
  uf: "PR",
  cep: "87014-200",
  telefones: ["(44) 3225-0871", "(44) 3031-7871"],
  whatsapp: "554499865542",
  link_whatsapp: "https://wa.me/554499865542",
  instagram: "dogmaniamaringa",
  link_instagram: "https://www.instagram.com/dogmaniamaringa/",
  horarios: [
    { dia: "Segunda a sexta", abre: "08:30", fecha: "19:00" },
    { dia: "Sábado", abre: "08:30", fecha: "12:30" },
  ],
  observacao_horarios: "Domingo: fechado.",
};

const CATEGORIAS = [
  { id: CAES, nome: "Cães", subcategorias: [{ id: RACAO, nome: "Ração", ligadas_ids: [] }] },
  { id: GATOS, nome: "Gatos", subcategorias: [] },
];

function produto(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    nome: `Produto ${n}`,
    preco: `${n}9.90`,
    selo: n === 1 ? "Promoção" : null,
    // Imagem local inexistente: exercita o aviso "Imagem indisponível" sem depender da rede.
    imagem_url: `/imagens/teste/p${n}.webp`,
    categoria: { id: CAES, nome: "Cães" },
    subcategoria: null,
    ...extra,
  };
}

const json = (rota: Route, corpo: unknown, status = 200) => rota.fulfill({ status, json: corpo });

async function simularApi(page: Page, opcoes: { falharLista?: boolean; fotosExtras?: string[] } = {}) {
  const pedidos: URL[] = [];
  await page.route("**/api/loja", (r) => json(r, LOJA));
  await page.route("**/api/categorias", (r) => json(r, CATEGORIAS));
  await page.route("**/api/destaques", (r) => json(r, [produto(1)]));
  await page.route("**/api/produtos?*", (r) => {
    const url = new URL(r.request().url());
    pedidos.push(url);
    if (opcoes.falharLista) {
      return json(r, { codigo: "servico_indisponivel", mensagem: "Fora.", campos: [] }, 503);
    }
    const pagina = Number(url.searchParams.get("pagina") ?? "1");
    const itens = pagina === 1 ? Array.from({ length: 12 }, (_, i) => produto(i + 1)) : [produto(13)];
    return json(r, { itens, total: 13, pagina, tamanho: 12, total_paginas: 2 });
  });
  await page.route(/\/api\/produtos\/[^/?]+$/, (r) => {
    const id = r.request().url().split("/").pop();
    if (id === produto(1).id) return json(r, { ...produto(1), descricao: "Descrição completa.", fotos_extras: opcoes.fotosExtras ?? [] });
    return json(r, { codigo: "nao_encontrado", mensagem: "Produto não encontrado.", campos: [] }, 404);
  });
  await page.route(/\/api\/produtos\/[^/]+\/relacionados$/, (r) => json(r, [produto(2), produto(3)]));
  return pedidos;
}

test.describe("F04–F06: catálogo, produto e contato", () => {
  test("lista, filtra e pagina preservando os filtros no endereço", async ({ page }) => {
    const pedidos = await simularApi(page);
    await page.goto(`/catalogo?busca=racao&categoria=${CAES}`);
    await expect(page.getByText("13 produtos encontrados")).toBeVisible();
    await expect(page.getByRole("list", { name: "Produtos" }).getByRole("article")).toHaveCount(12);
    await page.getByRole("link", { name: "Próxima página" }).click();
    await expect(page).toHaveURL(`/catalogo?busca=racao&categoria=${CAES}&pagina=2`);
    // O endereço muda antes do pedido: espera a página 2 chegar antes de olhar o pedido.
    await expect(page.getByRole("list", { name: "Produtos" }).getByRole("article")).toHaveCount(1);
    const ultimo = pedidos.at(-1);
    expect(ultimo?.searchParams.get("busca")).toBe("racao");
    expect(ultimo?.searchParams.get("pagina")).toBe("2");
    await page.getByRole("combobox", { name: "Categoria", exact: true }).selectOption(GATOS);
    await expect(page).toHaveURL(`/catalogo?busca=racao&categoria=${GATOS}`);
    await page.getByRole("combobox", { name: "Ordenar por" }).selectOption("menor_preco");
    await expect(page).toHaveURL(`/catalogo?busca=racao&categoria=${GATOS}&ordem=menor_preco`);
    await expect.poll(() => pedidos.at(-1)?.searchParams.get("ordem")).toBe("menor_preco");
  });

  test("filtros ficam na mesma linha e o filtro escolhido pode ser removido", async ({ page, isMobile }) => {
    await simularApi(page);
    await page.goto(`/catalogo?busca=racao&categoria=${CAES}&subcategoria=${RACAO}`);
    await expect(page.getByRole("combobox", { name: "Subcategoria" })).toHaveValue(RACAO);
    if (!isMobile) {
      const campos = [
        page.getByRole("searchbox", { name: "Buscar no catálogo" }),
        ...["Categoria", "Subcategoria", "Ordenar por"].map((name) => page.getByRole("combobox", { name, exact: true })),
      ];
      const caixas = await Promise.all(campos.map((campo) => campo.boundingBox()));
      const centros = caixas.map((c) => (c ? c.y + c.height / 2 : Number.NaN));
      for (const centro of centros) expect(Math.abs(centro - (centros[0] ?? 0))).toBeLessThanOrEqual(1);
    }
    await page.getByRole("button", { name: "Remover filtro: Ração" }).click();
    await expect(page).toHaveURL(`/catalogo?busca=racao&categoria=${CAES}`);
    await page.getByRole("switch", { name: "Só promoções" }).click();
    await expect(page).toHaveURL(`/catalogo?busca=racao&categoria=${CAES}&promocao=1`);
    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(page).toHaveURL("/catalogo");
    await expect(page.getByRole("heading", { level: 1, name: "Catálogo" })).toBeFocused();
  });

  test("nome comprido no seletor termina antes da seta", async ({ page }) => {
    const LONGA = "44444444-4444-4444-8444-444444444444";
    await simularApi(page);
    await page.route("**/api/categorias", (r) =>
      json(r, [
        {
          id: CAES,
          nome: "Cães",
          subcategorias: [
            { id: RACAO, nome: "Ração", ligadas_ids: [] },
            { id: LONGA, nome: "Brinquedos e Poleiros para pássaros de todos os tamanhos", ligadas_ids: [] },
          ],
        },
      ]),
    );
    // A faixa da seta precisa ser igual com nome curto e comprido: nenhuma letra por baixo dela.
    const faixaDaSeta = async (subcategoria: string) => {
      await page.goto(`/catalogo?categoria=${CAES}&subcategoria=${subcategoria}`);
      const campo = page.getByRole("combobox", { name: "Subcategoria" });
      await expect(campo).toHaveValue(subcategoria);
      await campo.scrollIntoViewIfNeeded();
      await page.evaluate("document.fonts.ready");
      const caixa = await campo.boundingBox();
      if (!caixa) throw new Error("seletor fora da tela");
      return page.screenshot({
        clip: { x: caixa.x + caixa.width - 31, y: caixa.y + 14, width: 31, height: caixa.height - 28 },
        animations: "disabled",
      });
    };
    const curta = await faixaDaSeta(RACAO);
    expect((await faixaDaSeta(LONGA)).equals(curta)).toBe(true);
  });

  test("busca em foco destaca a caixa inteira, sem quadrado por dentro", async ({ page }) => {
    await simularApi(page);
    await page.goto("/catalogo");
    for (const [nome, caixa] of [
      ["Buscar produtos", ".busca"],
      ["Buscar no catálogo", ".catalogo__linha"],
    ] as const) {
      const campo = page.getByRole("searchbox", { name: nome });
      await campo.focus();
      await expect(campo).toHaveCSS("outline-style", "none");
      await expect(page.locator(caixa)).toHaveCSS("border-top-color", "rgb(9, 50, 143)");
    }
  });

  test("endereço inválido volta ao padrão sem erro", async ({ page }) => {
    await simularApi(page);
    await page.goto("/catalogo?pagina=abc&categoria=xyz");
    await expect(page).toHaveURL("/catalogo");
    await expect(page.getByText("13 produtos encontrados")).toBeVisible();
  });

  test("falha da lista não parece catálogo vazio", async ({ page }) => {
    await simularApi(page, { falharLista: true });
    await page.goto("/catalogo");
    await expect(page.getByText("Não foi possível confirmar a disponibilidade dos produtos agora.")).toBeVisible();
    await expect(page.getByText("Nenhum produto encontrado")).toHaveCount(0);
  });

  test("cartão abre o produto, com WhatsApp pronto e relacionados", async ({ page }) => {
    await simularApi(page);
    await page.goto("/catalogo");
    await page.getByRole("link", { name: /^Produto 1$/ }).first().click();
    await expect(page).toHaveURL(`/produto/${produto(1).id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Produto 1" })).toBeVisible();
    const whatsapp = page.getByRole("link", { name: "Conversar no WhatsApp", exact: true });
    const texto = new URL((await whatsapp.getAttribute("href")) ?? "").searchParams.get("text") ?? "";
    expect(texto).toContain("Produto 1");
    expect(texto).toContain("Cães");
    expect(texto).toMatch(/formas de pagamento/);
    await expect(whatsapp).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.getByRole("region", { name: "Produtos relacionados" }).getByRole("article")).toHaveCount(2);
  });

  test("produto com várias fotos: tocar na miniatura troca a foto grande (ADR-013)", async ({ page }) => {
    await page.route("**/imagens/teste/**", (r) =>
      r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' }),
    );
    await simularApi(page, { fotosExtras: [2, 3, 4, 5, 6].map((n) => `/imagens/teste/extra${n}.webp`) });
    await page.goto(`/produto/${produto(1).id}`);
    const miniaturas = page.getByRole("list", { name: "Fotos do produto" });
    await expect(miniaturas.locator("img")).toHaveCount(6);
    await miniaturas.getByRole("button", { name: "Ver foto 3 de 6" }).click();
    await expect(page.getByRole("img", { name: "Produto 1, foto 3" })).toHaveAttribute("src", "/imagens/teste/extra3.webp");
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(violations).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth - window.innerWidth")).toBeLessThanOrEqual(0);
  });

  test("produto fora do catálogo mostra só 'Produto não encontrado'", async ({ page }) => {
    await simularApi(page);
    await page.goto(`/produto/${produto(99).id}`);
    await expect(page.getByRole("heading", { name: "Produto não encontrado" })).toBeVisible();
    await expect(page.getByRole("main").getByText(/R\$/)).toHaveCount(0);
  });

  test("rodapé mostra os dados oficiais vindos da API", async ({ page }) => {
    await simularApi(page);
    await page.goto("/catalogo");
    const rodape = page.getByRole("contentinfo");
    await expect(rodape.getByText(/87014-200/)).toBeVisible();
    await expect(rodape.getByRole("link", { name: "(44) 3225-0871" })).toHaveAttribute("href", "tel:+554432250871");
    await expect(rodape.getByText("Domingo: fechado.")).toBeVisible();
  });

  test("catálogo e produto sem violações WCAG A/AA", async ({ page }) => {
    await simularApi(page);
    for (const caminho of ["/catalogo", `/produto/${produto(1).id}`]) {
      await page.goto(caminho);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const resultado = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(resultado.violations).toEqual([]);
    }
  });
});
