import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * Lote 1D — F01 (home), F02 (cabeçalho e menu) e F17 (estados, rotas diretas, abas).
 * Celular e tablet primeiro (RN-41). A API é simulada por interceptação, no formato do contrato v0;
 * as regras do servidor (destaques só À venda, categorias do cadastro) são cobertas pelos Lotes 1B e 1C.
 */
const CAES = "11111111-1111-4111-8111-111111111111";
const GATOS = "22222222-2222-4222-8222-222222222222";
const RACAO = "33333333-3333-4333-8333-333333333333";

const CATEGORIAS = [
  {
    id: CAES,
    nome: "Cães",
    subcategorias: [
      { id: RACAO, nome: "Ração", ligadas_ids: [] },
      { id: "44444444-4444-4444-8444-444444444444", nome: "Brinquedos", ligadas_ids: [] },
    ],
  },
  { id: GATOS, nome: "Gatos", subcategorias: [] },
];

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

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const produto = (n: number) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  nome: `Produto ${n}`,
  preco: `${n}9.90`,
  selo: n === 1 ? "Novidade" : null,
  imagem_url: PIXEL,
  categoria: { id: CAES, nome: "Cães" },
  subcategoria: null,
});

interface Opcoes {
  destaques?: () => { status: number; json: unknown };
  categorias?: () => { status: number; json: unknown };
}

async function simularApi(page: Page, opcoes: Opcoes = {}) {
  const destaques = opcoes.destaques ?? (() => ({ status: 200, json: [1, 2, 3, 4, 5].map(produto) }));
  const categorias = opcoes.categorias ?? (() => ({ status: 200, json: CATEGORIAS }));
  await page.route("**/api/categorias", (rota) => rota.fulfill(categorias()));
  await page.route("**/api/loja", (rota) => rota.fulfill({ json: LOJA }));
  await page.route("**/api/destaques", (rota) => rota.fulfill(destaques()));
  await page.route(/\/api\/produtos(\?.*)?$/, (rota) =>
    rota.fulfill({ json: { itens: [], pagina: 1, tamanho: 12, total: 0, total_paginas: 0 } }),
  );
}

/** Em tela estreita as categorias ficam atrás do botão "Categorias". */
async function mostrarCategorias(page: Page) {
  const alternar = page.getByRole("button", { name: "Categorias", exact: true });
  if (await alternar.isVisible()) await alternar.click();
}

const menu = (page: Page) => page.getByRole("navigation", { name: "Categorias" });

async function semViolacoes(page: Page) {
  const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(resultado.violations).toEqual([]);
}

test.describe("F01: página inicial", () => {
  test("marca, banners, até 4 destaques e atalhos", async ({ page }) => {
    await simularApi(page);
    await page.goto("/");
    await expect(page.getByRole("link", { name: /Dogmania Pet Shop/ }).first()).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Dogmania Pet Shop" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Novidades da Dogmania" })).toBeVisible();

    const destaques = page.getByRole("region", { name: "Novidades da loja" }).getByRole("article");
    await expect(destaques).toHaveCount(4);
    await expect(destaques.first()).toContainText("R$ 19,90");
    await expect(page.locator("body")).not.toContainText(/mais vendid/i);

    const atalhos = page.getByRole("navigation", { name: "Atalhos" });
    await expect(atalhos.getByRole("link", { name: /Ver todos os produtos/ })).toHaveAttribute("href", "/catalogo");
    await expect(atalhos.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", LOJA.link_whatsapp);
    await expect(atalhos.getByRole("link", { name: /mapa/i })).toHaveAttribute("href", /google\.com\/maps\/search/);

    await destaques.first().getByRole("link").click();
    await expect(page).toHaveURL(/\/produto\/00000000-0000-4000-8000-000000000001$/);
  });

  test("carrossel avança a cada 6 s, pausa no botão e retoma", async ({ page }) => {
    await page.clock.install();
    await simularApi(page);
    await page.goto("/");
    const carrossel = page.getByRole("region", { name: "Novidades da Dogmania" });
    await expect(carrossel.getByRole("group", { name: "1 de 3" })).toBeVisible();
    await page.clock.runFor(6000);
    await expect(carrossel.getByRole("group", { name: "2 de 3" })).toBeVisible();

    // Só aparece no foco do teclado (WCAG 2.2.2): com mouse e toque, fica fora da vista.
    await expect(page.getByRole("button", { name: "Pausar banners" })).toHaveCSS("opacity", "0");
    await page.getByRole("button", { name: "Pausar banners" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Retomar banners" })).toHaveCSS("opacity", "1");
    await page.mouse.move(0, 0); // tira o ponteiro de cima: só o botão segura a pausa
    await page.clock.runFor(20000);
    await expect(carrossel.getByRole("group", { name: "2 de 3" })).toBeVisible();

    await page.getByRole("button", { name: "Retomar banners" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Mostrar banner 1 de 3" }).click();
    await expect(carrossel.getByRole("group", { name: "1 de 3" })).toBeVisible();
  });

  test("com menos movimento o carrossel não avança sozinho (RNF-30)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.install();
    await simularApi(page);
    await page.goto("/");
    const carrossel = page.getByRole("region", { name: "Novidades da Dogmania" });
    await page.clock.runFor(20000);
    await expect(carrossel.getByRole("group", { name: "1 de 3" })).toBeVisible();
    await page.getByRole("button", { name: "Próximo banner" }).click();
    await expect(carrossel.getByRole("group", { name: "2 de 3" })).toBeVisible();
  });

  test("falha nos destaques oferece nova tentativa e contato; não diz que não há produtos", async ({ page }) => {
    let chamadas = 0;
    await simularApi(page, {
      destaques: () =>
        ++chamadas === 1
          ? { status: 500, json: { codigo: "erro_interno", mensagem: "x", campos: [] } }
          : { status: 200, json: [produto(1)] },
    });
    await page.goto("/");
    const secao = page.getByRole("region", { name: "Novidades da loja" });
    const alerta = secao.getByRole("alert");
    await expect(alerta).toBeVisible();
    await expect(secao).not.toContainText(/ainda não há/i);
    await expect(alerta.getByRole("link", { name: /WhatsApp/ })).toBeVisible();
    await semViolacoes(page);
    await alerta.getByRole("button", { name: "Tentar novamente" }).click();
    await expect(secao.getByRole("article")).toHaveCount(1);
  });

  test("sem rolagem horizontal em 320 px (RNF-31)", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await simularApi(page);
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Novidades da loja" }).getByRole("article")).toHaveCount(4);
    // Expressão em texto: o tsconfig dos testes E2E não carrega os tipos do DOM.
    const transborda = await page.evaluate<boolean>(
      "document.documentElement.scrollWidth > document.documentElement.clientWidth",
    );
    expect(transborda).toBe(false);
  });

  test("sem violações WCAG A/AA na home carregada", async ({ page }) => {
    await simularApi(page);
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Novidades da loja" }).getByRole("article")).toHaveCount(4);
    await semViolacoes(page);
  });
});

test.describe("F02: cabeçalho e menu de categorias", () => {
  test("categorias do cadastro; clique filtra; Todos remove a categoria", async ({ page }) => {
    await simularApi(page);
    await page.goto("/");
    await mostrarCategorias(page);
    await menu(page).getByRole("link", { name: "Cães" }).click();
    await expect(page).toHaveURL(`/catalogo?categoria=${CAES}`);
    await mostrarCategorias(page);
    await menu(page).getByRole("link", { name: "Todos" }).click();
    await expect(page).toHaveURL("/catalogo");
  });

  test("subcategoria pelo botão (toque ou clique), com fundo escurecido", async ({ page }) => {
    await simularApi(page);
    await page.goto("/");
    await mostrarCategorias(page);
    const botao = menu(page).getByRole("button", { name: "Subcategorias de Cães" });
    await botao.click();
    await expect(botao).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("fundo-menu")).toHaveClass(/navegacao__fundo--visivel/);
    await semViolacoes(page);
    await menu(page).getByRole("link", { name: "Ração" }).click();
    await expect(page).toHaveURL(`/catalogo?categoria=${CAES}&subcategoria=${RACAO}`);
    await expect(page.getByTestId("fundo-menu")).not.toHaveClass(/navegacao__fundo--visivel/);
  });

  test("teclado: Seta para baixo abre, setas percorrem e Escape fecha devolvendo o foco", async ({ page, isMobile }) => {
    test.skip(isMobile, "teclado físico: coberto no computador");
    await simularApi(page);
    await page.goto("/");
    const botao = menu(page).getByRole("button", { name: "Subcategorias de Cães" });
    await botao.focus();
    await page.keyboard.press("ArrowDown");
    await expect(menu(page).getByRole("link", { name: "Ração" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(menu(page).getByRole("link", { name: "Brinquedos" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(botao).toHaveAttribute("aria-expanded", "false");
    await expect(botao).toBeFocused();
  });

  test("mouse: passar o ponteiro abre e permite ir até as opções", async ({ page, isMobile }) => {
    test.skip(isMobile, "passagem do ponteiro não existe em toque");
    await simularApi(page);
    await page.goto("/");
    await menu(page).getByRole("link", { name: "Cães" }).hover();
    const opcao = menu(page).getByRole("link", { name: "Ração" });
    await expect(opcao).toBeVisible();
    await opcao.hover();
    await expect(opcao).toBeVisible();
    // Sair do item: o fundo escurecido cobre a página, então o ponteiro vai a um ponto livre dela.
    await page.mouse.move(5, (page.viewportSize()?.height ?? 600) - 5);
    await expect(opcao).toBeHidden();
  });

  // "letras largas" imita aparelhos em que a fonte ocupa mais espaço e o texto ganha linhas (Linux, Android).
  for (const [letras, estilo] of [
    ["letras normais", ""],
    ["letras largas", ".carrossel__cartao * { letter-spacing: 0.06em !important; }"],
  ] as const)
  test(`setas do carrossel não encostam no cartão de informações (${letras})`, async ({ page }) => {
    await simularApi(page);
    for (const largura of [320, 390, 640, 768, 820, 1024, 1366, 1600]) {
      const alturas: number[] = [];
      await page.setViewportSize({ width: largura, height: 800 });
      await page.goto("/");
      if (estilo) await page.addStyleTag({ content: estilo });
      for (let i = 0; i < 3; i += 1) {
        const cartao = await page.locator(".carrossel__banner:not([hidden]) .carrossel__cartao").boundingBox();
        if (!cartao) throw new Error("cartão fora da tela");
        for (const nome of ["Banner anterior", "Próximo banner"]) {
          const seta = await page.getByRole("button", { name: nome }).boundingBox();
          if (!seta) throw new Error("seta fora da tela");
          const separados =
            seta.x + seta.width <= cartao.x ||
            seta.x >= cartao.x + cartao.width ||
            seta.y + seta.height <= cartao.y ||
            seta.y >= cartao.y + cartao.height;
          expect(separados, `${nome}, banner ${i + 1}, ${largura}px`).toBe(true);
        }
        alturas.push(Math.round(cartao.height));
        // O cartão cabe inteiro no banner e não cobre os indicadores.
        const banner = await page.getByTestId("trilho-carrossel").boundingBox();
        const pontos = await page.getByRole("button", { name: "Mostrar banner 3 de 3" }).boundingBox();
        if (!banner || !pontos) throw new Error("carrossel fora da tela");
        expect(cartao.y, `topo do cartão, ${largura}px`).toBeGreaterThanOrEqual(banner.y);
        expect(cartao.y + cartao.height, `base do cartão, ${largura}px`).toBeLessThanOrEqual(banner.y + banner.height + 1);
        expect(pontos.x + pontos.width <= cartao.x || pontos.y >= cartao.y + cartao.height, `pontos, ${largura}px`).toBe(true);
        await page.getByRole("button", { name: "Próximo banner" }).click();
      }
      expect(new Set(alturas).size, `cartões do mesmo tamanho, ${largura}px: ${alturas}`).toBe(1);
    }
  });

  test("mouse: a animação do bichinho deixa o nome da categoria inteiro", async ({ page, isMobile }) => {
    test.skip(isMobile, "passagem do ponteiro não existe em toque");
    const nomes = ["Cães", "Gatos", "Pássaros", "Peixes", "Outros Pets", "Rações", "Higiene", "Brinquedos"];
    await simularApi(page, {
      categorias: () => ({
        status: 200,
        json: nomes.map((nome, i) => ({
          id: `0000000${i}-0000-4000-8000-000000000000`,
          nome,
          subcategorias: [{ id: `0000000${i}-1111-4111-8111-000000000000`, nome: "Ração", ligadas_ids: [] }],
        })),
      }),
    });
    for (const largura of [1024, 1366]) {
      await page.setViewportSize({ width: largura, height: 700 });
      await page.goto("/");
      for (const nome of nomes) {
        const link = menu(page).getByRole("link", { name: nome, exact: true });
        await link.hover();
        await expect(link.locator(".navegacao__pet")).toHaveCSS("opacity", "1");
        // Nada pode ficar por cima do nome, em nenhum ponto dele, com o bichinho já aberto.
        await expect
          .poll(() =>
            page.evaluate(`(() => {
              const elemento = document.querySelector(".navegacao__link:hover");
              if (!elemento) return "sem ponteiro";
              // Largura final do bichinho: é quando o nome está mais para a direita.
              const pet = elemento.querySelector(".navegacao__pet").getBoundingClientRect().width;
              if (pet < parseFloat(getComputedStyle(elemento).getPropertyValue("--tamanho-pet")) - 0.5) return "abrindo";
              const { left, right, top, height } = elemento.querySelector(".navegacao__rotulo").getBoundingClientRect();
              const cobertos = [0.02, 0.25, 0.5, 0.75, 0.98].filter(
                (parte) => !elemento.contains(document.elementFromPoint(left + (right - left) * parte, top + height / 2)),
              );
              const seta = elemento.parentElement.querySelector(".navegacao__abrir").getBoundingClientRect();
              if (seta.left < right || seta.right > window.innerWidth) return "seta fora do lugar";
              return cobertos.length === 0 ? "inteiro" : "coberto em " + cobertos;
            })()`),
          )
          .toBe("inteiro");
      }
    }
  });

  test("clique fora fecha o menu", async ({ page }) => {
    await simularApi(page);
    await page.goto("/");
    await mostrarCategorias(page);
    const botao = menu(page).getByRole("button", { name: "Subcategorias de Cães" });
    await botao.click();
    const altura = page.viewportSize()?.height ?? 600;
    await page.getByTestId("fundo-menu").click({ position: { x: 5, y: altura - 5 } });
    await expect(page.getByTestId("fundo-menu")).toBeHidden();
    // Em tela estreita, clicar fora recolhe a lista inteira de categorias (o botão some).
    if (await botao.isVisible()) await expect(botao).toHaveAttribute("aria-expanded", "false");
  });

  test("busca leva ao catálogo com o termo; a categoria atual é mantida", async ({ page }) => {
    await simularApi(page);
    await page.goto(`/catalogo?categoria=${CAES}`);
    const campo = page.getByRole("banner").getByRole("searchbox", { name: "Buscar produtos" });
    await campo.fill("coleira");
    await campo.press("Enter");
    await expect(page).toHaveURL(`/catalogo?busca=coleira&categoria=${CAES}`);
  });

  test("categorias fora do ar: Todos continua e há nova tentativa", async ({ page }) => {
    let chamadas = 0;
    await simularApi(page, {
      categorias: () =>
        ++chamadas === 1
          ? { status: 503, json: { codigo: "servico_indisponivel", mensagem: "x", campos: [] } }
          : { status: 200, json: CATEGORIAS },
    });
    await page.goto("/");
    await mostrarCategorias(page);
    await expect(menu(page).getByRole("link", { name: "Todos" })).toBeVisible();
    await menu(page).getByRole("button", { name: "Tentar carregar as categorias de novo" }).click();
    await expect(menu(page).getByRole("link", { name: "Gatos" })).toBeVisible();
  });
});

test.describe("F17: rotas diretas, recarga e abas", () => {
  test("link direto e recarga preservam os filtros válidos", async ({ page }) => {
    await simularApi(page);
    const endereco = `/catalogo?busca=ra%C3%A7%C3%A3o&categoria=${CAES}&subcategoria=${RACAO}`;
    await page.goto(endereco);
    await page.reload();
    // A página do catálogo (Lote 1B) pode acrescentar parâmetros próprios; os filtros têm de continuar.
    const url = new URL(page.url());
    expect(url.pathname).toBe("/catalogo");
    expect(url.searchParams.get("busca")).toBe("ração");
    expect(url.searchParams.get("categoria")).toBe(CAES);
    expect(url.searchParams.get("subcategoria")).toBe(RACAO);
    await expect(page.getByRole("banner").getByRole("searchbox", { name: "Buscar produtos" })).toHaveValue("ração");
    await expect(menu(page).getByRole("link", { name: "Cães", includeHidden: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("parâmetro inválido não marca categoria e não quebra a página", async ({ page }) => {
    await simularApi(page);
    await page.goto("/catalogo?categoria=abc&subcategoria=%3Cscript%3E");
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(menu(page).getByRole("link", { name: "Todos", includeHidden: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  for (const caminho of ["/", "/dogmania-painel", "/qualquer/coisa"]) {
    test(`abrir e recarregar ${caminho} diretamente`, async ({ page }) => {
      await simularApi(page);
      await page.route("**/api/admin/sessao", (rota) =>
        rota.fulfill({ status: 401, json: { codigo: "nao_autenticado", mensagem: "Entre.", campos: [] } }),
      );
      await page.goto(caminho);
      await page.reload();
      await expect(page.getByRole("banner")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  }

  test("mudança de categorias avisada em uma aba atualiza a outra (RF-COM-04)", async ({ context }) => {
    let versao = 1;
    const aba1 = await context.newPage();
    const aba2 = await context.newPage();
    for (const aba of [aba1, aba2]) {
      await simularApi(aba, {
        categorias: () => ({
          status: 200,
          json: versao === 1 ? CATEGORIAS : [...CATEGORIAS, { id: "99999999-9999-4999-8999-999999999999", nome: "Répteis", subcategorias: [] }],
        }),
      });
      await aba.goto("/");
      await expect(menu(aba).getByRole("link", { name: "Gatos", includeHidden: true })).toBeAttached();
    }
    versao = 2;
    // O painel (Lote 2) chama avisarMudancaCatalogo("categorias") depois da confirmação; aqui o aviso
    // é enviado pelo mesmo canal que ele usa.
    await aba1.evaluate(() => {
      const canal = new BroadcastChannel("dogmania:catalogo");
      canal.postMessage({ id: "e2e-1", tipo: "categorias", em: Date.now() });
      canal.close();
    });
    await expect(menu(aba2).getByRole("link", { name: "Répteis", includeHidden: true })).toBeAttached();
  });
});
