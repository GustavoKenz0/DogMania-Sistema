import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";

/**
 * F09, F10, F13 — cadastro, edição e imagem do produto pela tela (caixa preta, Lote 2B).
 * O backend destas rotas é da fase seguinte (hoje 501): a API é simulada por interceptação,
 * no formato do contrato congelado docs/api/openapi-v0.json.
 */
const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-e2e",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

const CAES = "c0000000-0000-4000-8000-000000000001";
const RACAO = "50000000-0000-4000-8000-000000000001";
const PETISCOS = "50000000-0000-4000-8000-000000000002";
const PRODUTO_ID = "a0000000-0000-4000-8000-000000000001";

const CATEGORIAS = [
  {
    id: CAES,
    nome: "Cães",
    ordem: 1,
    quantidade_produtos: 1,
    subcategorias: [
      { id: RACAO, nome: "Ração", ligadas_ids: [], quantidade_produtos: 1 },
      { id: PETISCOS, nome: "Petiscos e Ossos", ligadas_ids: [], quantidade_produtos: 0 },
    ],
  },
];

function produto(extra: Record<string, unknown> = {}) {
  return {
    id: PRODUTO_ID,
    nome: "Ração Premium",
    preco: "199.90",
    categoria: { id: CAES, nome: "Cães" },
    subcategoria: null,
    subcategoria_legada: "Rações Antigas",
    selo: null,
    imagem_url: "https://cdn.exemplo.com/racao.jpg",
    imagem: { tipo: "url", url: "https://cdn.exemplo.com/racao.jpg" },
    imagens_extras: [],
    fotos_extras: [],
    descricao: "Ração para cães adultos.",
    disponibilidade: "sem_estoque",
    criado_em: "2026-12-01T10:00:00Z",
    atualizado_em: "2026-12-01T10:00:00Z",
    ...extra,
  };
}

const CAMPO_FOTOS = "Escolher fotos (JPG, PNG ou WebP, até 5 MB cada)";
const CAMPO_ENDERECO = "Ou use o endereço de uma foto (HTTPS)";

/** PNG de 1×1 pixel. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

interface Servidor {
  escritas: Request[];
  imagens: Request[];
}

async function simularServidor(
  page: Page,
  opcoes: { atrasoPost?: number; produto?: ReturnType<typeof produto> | null } = {},
): Promise<Servidor> {
  const servidor: Servidor = { escritas: [], imagens: [] };
  await page.route("**/api/admin/sessao", (rota) => rota.fulfill({ json: SESSAO }));
  await page.route("**/api/admin/categorias", (rota) => rota.fulfill({ json: CATEGORIAS }));
  // Imagens externas da prévia não saem da máquina de teste.
  await page.route("https://cdn.exemplo.com/**", (rota) =>
    rota.fulfill({ contentType: "image/png", body: PNG }),
  );
  await page.route("**/api/admin/imagens", (rota) => {
    servidor.imagens.push(rota.request());
    return rota.fulfill({
      status: 201,
      json: {
        chave: `produtos/${servidor.imagens.length}.webp`,
        url: `/imagens/produtos/${servidor.imagens.length}.webp`,
      },
    });
  });
  await page.route("**/api/admin/produtos**", async (rota) => {
    const pedido = rota.request();
    const caminho = new URL(pedido.url()).pathname;
    if (pedido.method() === "GET" && caminho === `/api/admin/produtos/${PRODUTO_ID}`) {
      return opcoes.produto === null
        ? rota.fulfill({
            status: 404,
            json: { codigo: "nao_encontrado", mensagem: "Não encontrado.", campos: [] },
          })
        : rota.fulfill({ json: opcoes.produto ?? produto() });
    }
    if (pedido.method() === "GET") {
      // Lista do painel (Lote 2A): fora do escopo deste teste.
      return rota.fulfill({
        status: 503,
        json: { codigo: "servico_indisponivel", mensagem: "x", campos: [] },
      });
    }
    servidor.escritas.push(pedido);
    if (opcoes.atrasoPost) await new Promise((r) => setTimeout(r, opcoes.atrasoPost));
    // Devolve o que recebeu, como o servidor real faria.
    const corpo = pedido.postDataJSON() as Record<string, unknown>;
    return rota.fulfill({
      status: pedido.method() === "POST" ? 201 : 200,
      json: produto({
        ...corpo,
        categoria: { id: corpo.categoria_id, nome: "Cães" },
        subcategoria: corpo.subcategoria_id ? { id: corpo.subcategoria_id, nome: "Sub" } : null,
        categoria_id: undefined,
        subcategoria_id: undefined,
      }),
    });
  });
  return servidor;
}

test.describe("F09/F13: cadastro de produto", () => {
  test("cadastrar com imagem por endereço HTTPS e voltar ao painel", async ({ page }) => {
    const servidor = await simularServidor(page);
    await page.goto("/dogmania-painel/produtos/novo");
    await expect(page.getByRole("heading", { name: "Novo produto", level: 1 })).toBeVisible();

    await page.getByLabel("Nome do produto").fill("  Coleira Azul  ");
    await page.getByLabel("Descrição").fill("Coleira de nylon para cães médios.");
    await page.getByLabel("Preço (R$)").fill("1.234,50");
    await page.getByLabel("Categoria", { exact: true }).selectOption({ label: "Cães" });
    await page.getByLabel("Subcategoria (opcional)").selectOption({ label: "Petiscos e Ossos" });
    await page.getByLabel(CAMPO_ENDERECO).fill("https://cdn.exemplo.com/coleira.png");
    await page.getByRole("button", { name: "Adicionar endereço" }).click();
    await expect(page.getByAltText("Prévia da foto 1")).toBeVisible();

    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);

    await page.getByRole("button", { name: "Cadastrar produto" }).click();
    await expect(page).toHaveURL(/\/dogmania-painel$/);
    expect(servidor.escritas).toHaveLength(1);
    const post = servidor.escritas[0];
    expect(post?.method()).toBe("POST");
    expect(await post?.headerValue("x-csrf-token")).toBe("csrf-e2e");
    expect(await post?.headerValue("idempotency-key")).toMatch(/^[0-9a-f-]{36}$/);
    expect(post?.postDataJSON()).toEqual({
      nome: "Coleira Azul",
      descricao: "Coleira de nylon para cães médios.",
      preco: "1234.50",
      categoria_id: CAES,
      subcategoria_id: PETISCOS,
      selo: null,
      imagem: { tipo: "url", url: "https://cdn.exemplo.com/coleira.png" },
      imagens_extras: [],
      disponibilidade: "a_venda",
    });
  });

  test("escolher várias fotos já envia; trocar a principal e excluir no X", async ({ page }) => {
    const servidor = await simularServidor(page);
    await page.goto("/dogmania-painel/produtos/novo");
    await page.getByLabel("Nome do produto").fill("Ração");
    await page.getByLabel("Descrição").fill("Boa.");
    await page.getByLabel("Preço (R$)").fill("10");
    await page.getByLabel("Categoria", { exact: true }).selectOption({ label: "Cães" });
    await page
      .getByLabel(CAMPO_FOTOS)
      .setInputFiles(["a", "b", "c"].map((n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: PNG })));

    // Nenhum clique de envio: as três vão sozinhas.
    await expect(page.getByRole("button", { name: /^Tornar principal/ })).toHaveCount(2);
    await expect(page.getByText("Na fila…")).toHaveCount(0);
    await expect.poll(() => servidor.imagens.length).toBe(3);
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    expect(await page.getByAltText("Prévia da foto 1").getAttribute("src")).toMatch(/^data:image\/png;base64,/);
    expect(await servidor.imagens[0]?.headerValue("x-csrf-token")).toBe("csrf-e2e");
    expect(await servidor.imagens[0]?.headerValue("content-type")).toMatch(/^multipart\/form-data/);

    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);
    const largura = await page.evaluate("document.documentElement.scrollWidth - window.innerWidth");
    expect(largura).toBeLessThanOrEqual(0);
    // A caixa das fotos fica dentro do cartão, mesmo com a página sem rolagem lateral.
    const caixa = await page.getByRole("group", { name: "Fotos do produto" }).boundingBox();
    const nome = await page.getByLabel("Nome do produto").boundingBox();
    expect((caixa?.x ?? 0) + (caixa?.width ?? 0)).toBeLessThanOrEqual((nome?.x ?? 0) + (nome?.width ?? 0) + 1);

    await page.getByRole("button", { name: "Tornar principal a foto 3" }).click();
    const excluir = page.getByRole("button", { name: "Excluir foto 2" });
    const alvo = await excluir.boundingBox();
    expect(Math.min(alvo?.width ?? 0, alvo?.height ?? 0)).toBeGreaterThanOrEqual(44);
    await excluir.click();

    await page.getByRole("button", { name: "Cadastrar produto" }).click();
    await expect(page).toHaveURL(/\/dogmania-painel$/);
    expect(servidor.escritas[0]?.postDataJSON()).toMatchObject({
      imagem: { tipo: "arquivo", chave: "produtos/3.webp" },
      imagens_extras: [{ tipo: "arquivo", chave: "produtos/2.webp" }],
    });
  });

  test("erros por campo sem envio; arquivo de tipo errado recusado na tela", async ({ page }) => {
    const servidor = await simularServidor(page);
    await page.goto("/dogmania-painel/produtos/novo");
    await page.getByRole("button", { name: "Cadastrar produto" }).click();
    await expect(page.getByLabel("Nome do produto")).toBeFocused();
    await expect(page.getByText("Informe o nome do produto.")).toBeVisible();
    await expect(page.getByText("Informe o preço.")).toBeVisible();
    await page
      .getByLabel(CAMPO_FOTOS)
      .setInputFiles({ name: "anima.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
    await expect(page.getByText("anima.gif: Use uma imagem JPG, PNG ou WebP.")).toBeVisible();
    expect(servidor.escritas).toHaveLength(0);
    expect(servidor.imagens).toHaveLength(0);
  });

  test("duplo clique envia um único cadastro", async ({ page }) => {
    const servidor = await simularServidor(page, { atrasoPost: 500 });
    await page.goto("/dogmania-painel/produtos/novo");
    await page.getByLabel("Nome do produto").fill("Ração");
    await page.getByLabel("Descrição").fill("Boa.");
    await page.getByLabel("Preço (R$)").fill("10");
    await page.getByLabel("Categoria", { exact: true }).selectOption({ label: "Cães" });
    await page.getByLabel(CAMPO_ENDERECO).fill("https://cdn.exemplo.com/a.png");
    await page.getByLabel(CAMPO_ENDERECO).press("Enter");
    await page.getByRole("button", { name: "Cadastrar produto" }).dblclick();
    await expect(page.getByRole("button", { name: "Cadastrando…" })).toBeDisabled();
    await expect(page).toHaveURL(/\/dogmania-painel$/);
    expect(servidor.escritas).toHaveLength(1);
  });

  test("preço com ponto de milhar mostra o valor que será salvo; 0.500 é recusado", async ({ page }) => {
    await simularServidor(page);
    await page.goto("/dogmania-painel/produtos/novo");
    const preco = page.getByLabel("Preço (R$)");
    await preco.fill("199.999");
    await expect(page.getByText(/Será salvo como R\$ 199\.999,00/)).toBeVisible();
    await preco.fill("0.500");
    await page.getByRole("button", { name: "Cadastrar produto" }).click();
    await expect(page.getByText("O preço pode ter no máximo duas casas decimais.")).toBeVisible();
  });

  test("sair com alterações pede confirmação", async ({ page }) => {
    await simularServidor(page);
    await page.goto("/dogmania-painel/produtos/novo");
    await page.getByLabel("Nome do produto").fill("Rascunho");
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("alertdialog", { name: "Descartar as alterações?" })).toBeVisible();
    await page.getByRole("button", { name: "Continuar editando" }).click();
    await expect(page.getByLabel("Nome do produto")).toHaveValue("Rascunho");
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.getByRole("button", { name: "Descartar e sair" }).click();
    await expect(page).toHaveURL(/\/dogmania-painel$/);
  });
});

test.describe("F10: edição de produto", () => {
  test("subcategoria legada preservada e o produto inteiro no PUT", async ({ page }) => {
    const servidor = await simularServidor(page);
    await page.goto(`/dogmania-painel/produtos/${PRODUTO_ID}/editar`);
    await expect(page.getByLabel("Nome do produto")).toHaveValue("Ração Premium");
    await expect(page.getByText(/Subcategoria antiga: Rações Antigas/)).toBeVisible();

    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);

    await page.getByLabel("Preço (R$)").fill("149,90");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page).toHaveURL(/\/dogmania-painel$/);
    const put = servidor.escritas[0];
    expect(put?.method()).toBe("PUT");
    expect(put?.postDataJSON()).toEqual({
      nome: "Ração Premium",
      descricao: "Ração para cães adultos.",
      preco: "149.90",
      categoria_id: CAES,
      subcategoria_id: null,
      selo: null,
      imagem: { tipo: "url", url: "https://cdn.exemplo.com/racao.jpg" },
      imagens_extras: [],
      disponibilidade: "sem_estoque",
    });
  });

  test("produto inexistente mostra 'Produto não encontrado'", async ({ page }) => {
    await simularServidor(page, { produto: null });
    await page.goto(`/dogmania-painel/produtos/${PRODUTO_ID}/editar`);
    await expect(
      page.getByRole("heading", { name: "Produto não encontrado", level: 1 }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Voltar ao painel" }).click();
    await expect(page).toHaveURL(/\/dogmania-painel$/);
  });
});
