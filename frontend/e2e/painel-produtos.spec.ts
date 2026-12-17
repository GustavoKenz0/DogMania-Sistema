import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * F08, F11, F12 — lista de produtos do painel (caixa preta, Lote 2A). O backend destas rotas
 * vem na fase seguinte: a API é simulada por interceptação com um servidor mínimo em memória,
 * no formato do contrato congelado (docs/api/openapi-v0.json, PaginaProdutosAdmin).
 */
const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-e2e",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

type Disponibilidade = "a_venda" | "sem_estoque";
interface Produto {
  id: string;
  nome: string;
  preco: string;
  categoria: { id: string; nome: string };
  subcategoria: { id: string; nome: string } | null;
  subcategoria_legada: string | null;
  selo: string | null;
  imagem_url: string;
  imagem: { tipo: "url"; url: string };
  descricao: string;
  disponibilidade: Disponibilidade;
  criado_em: string;
  atualizado_em: string;
}

// Imagem embutida: o teste não depende de rede externa.
const IMAGEM =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='72' height='72'><rect width='72' height='72' fill='%23e6f0f7'/></svg>";

function produto(n: number, nome: string, categoria: string, disponibilidade: Disponibilidade): Produto {
  return {
    id: `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    nome,
    preco: `${10 + n}.90`,
    categoria: { id: `c0000000-0000-4000-8000-00000000000${n % 3}`, nome: categoria },
    subcategoria: null,
    subcategoria_legada: null,
    selo: n === 1 ? "Oferta" : null,
    imagem_url: IMAGEM,
    imagem: { tipo: "url", url: IMAGEM },
    descricao: "Descrição.",
    disponibilidade,
    criado_em: "2026-12-10T10:00:00Z",
    atualizado_em: "2026-12-10T10:00:00Z",
  };
}

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

async function simularServidor(page: Page) {
  const produtos = [
    produto(1, "Ração Premium 15 kg", "Rações", "a_venda"),
    produto(2, "Osso de couro", "Brinquedos", "sem_estoque"),
    produto(3, "Areia sanitária", "Gatos", "a_venda"),
  ];
  const csrfRecebidos: (string | null)[] = [];
  await page.route("**/api/admin/sessao", (rota) => rota.fulfill({ json: SESSAO }));
  await page.route("**/api/admin/produtos**", async (rota) => {
    const pedido = rota.request();
    const url = new URL(pedido.url());
    const partes = url.pathname.split("/").filter(Boolean).slice(3);
    if (pedido.method() === "GET" && partes.length === 0) {
      const busca = normalizar(url.searchParams.get("busca") ?? "");
      const filtro = url.searchParams.get("disponibilidade") ?? "todos";
      const daBusca = produtos.filter(
        (p) => !busca || normalizar(p.nome).includes(busca) || normalizar(p.categoria.nome).includes(busca),
      );
      const itens = daBusca.filter((p) => filtro === "todos" || p.disponibilidade === filtro);
      const aVenda = daBusca.filter((p) => p.disponibilidade === "a_venda").length;
      return rota.fulfill({
        json: {
          itens,
          total: itens.length,
          pagina: 1,
          tamanho: 24,
          total_paginas: itens.length ? 1 : 0,
          contagem: { todos: daBusca.length, a_venda: aVenda, sem_estoque: daBusca.length - aVenda, promocao: 0 },
        },
      });
    }
    csrfRecebidos.push(await pedido.headerValue("x-csrf-token"));
    const indice = produtos.findIndex((p) => p.id === partes[0]);
    if (indice < 0) {
      return rota.fulfill({
        status: 404,
        json: { codigo: "nao_encontrado", mensagem: "Não encontrado.", campos: [] },
      });
    }
    if (pedido.method() === "PUT" && partes[1] === "disponibilidade") {
      const corpo = pedido.postDataJSON() as { disponibilidade: Disponibilidade };
      const alvo = produtos[indice] as Produto;
      alvo.disponibilidade = corpo.disponibilidade;
      return rota.fulfill({ json: alvo });
    }
    if (pedido.method() === "DELETE" && partes.length === 1) {
      produtos.splice(indice, 1);
      return rota.fulfill({ status: 204 });
    }
    return rota.fulfill({ status: 405 });
  });
  return { csrfRecebidos };
}

test.describe("F08: lista de produtos no painel", () => {
  test("lista, contagens, busca por categoria e filtro", async ({ page }) => {
    await simularServidor(page);
    await page.goto("/dogmania-painel");
    await expect(page.getByRole("heading", { name: "Painel da loja" })).toBeVisible();
    await expect(page.getByRole("listitem", { name: "Ração Premium 15 kg" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Todos (3)" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Sem estoque (1)" })).toBeVisible();

    const secoes = page.getByRole("navigation", { name: "Seções do painel" });
    await expect(secoes.getByRole("link", { name: "Novo produto" })).toHaveAttribute(
      "href",
      "/dogmania-painel/produtos/novo",
    );
    await expect(secoes.getByRole("link", { name: "Histórico" })).toHaveAttribute("href", "/dogmania-painel/historico");
    await expect(secoes.getByRole("link", { name: "Alertas" })).toHaveAttribute("href", "/dogmania-painel/alertas");

    await page.getByRole("searchbox", { name: "Buscar por nome ou categoria" }).fill("racoes");
    await page.getByRole("button", { name: "Buscar produtos" }).click();
    await expect(page).toHaveURL(/busca=racoes/);
    await expect(page.getByRole("list", { name: "Produtos" }).getByRole("listitem")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Todos (1)" })).toBeVisible();

    await page.getByRole("searchbox", { name: "Buscar por nome ou categoria" }).fill("");
    await page.getByRole("button", { name: "Buscar produtos" }).click();
    await page.getByRole("button", { name: /^Sem estoque/ }).click();
    await expect(page).toHaveURL(/disponibilidade=sem_estoque/);
    await expect(page.getByRole("listitem", { name: "Osso de couro" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Produtos" }).getByRole("listitem")).toHaveCount(1);

    // Recarregar preserva o filtro (fica no endereço).
    await page.reload();
    await expect(page.getByRole("button", { name: /^Sem estoque/ })).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("F11 e F12: estado e exclusão", () => {
  test("marcar sem estoque e voltar a ficar à venda, sem apagar", async ({ page }) => {
    const servidor = await simularServidor(page);
    await page.goto("/dogmania-painel");
    const racao = page.getByRole("listitem", { name: "Ração Premium 15 kg" });
    await racao.getByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Ração Premium 15 kg agora está Sem estoque e não aparece no site." }),
    ).toBeVisible();
    await expect(racao.getByText("Sem estoque", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sem estoque (2)" })).toBeVisible();

    await racao.getByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: false }).click();
    await expect(page.getByText("Ração Premium 15 kg voltou a ficar À venda e aparece no site.")).toBeVisible();
    await expect(racao.getByText("À venda", { exact: true })).toBeVisible();
    expect(servidor.csrfRecebidos).toEqual(["csrf-e2e", "csrf-e2e"]);
  });

  test("excluir pede confirmação que identifica o produto; cancelar mantém", async ({ page }) => {
    const servidor = await simularServidor(page);
    await page.goto("/dogmania-painel");
    await page.getByRole("button", { name: "Excluir Osso de couro" }).click();
    const dialogo = page.getByRole("group", { name: "Excluir o produto Osso de couro" });
    await expect(dialogo).toContainText("Brinquedos");
    await expect(dialogo).toContainText("A exclusão é definitiva");
    await page.keyboard.press("Escape");
    await expect(dialogo).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Excluir Osso de couro" })).toBeFocused();
    expect(servidor.csrfRecebidos).toHaveLength(0);

    await page.getByRole("button", { name: "Excluir Osso de couro" }).click();
    await page.getByRole("button", { name: "Excluir definitivamente" }).click();
    await expect(page.getByText("Produto Osso de couro excluído definitivamente.")).toBeVisible();
    await expect(page.getByRole("listitem", { name: "Osso de couro" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Todos (2)" })).toBeVisible();
    expect(servidor.csrfRecebidos).toEqual(["csrf-e2e"]);
  });

  test("sem violações de acessibilidade (WCAG AA), com a confirmação aberta", async ({ page }) => {
    await simularServidor(page);
    await page.goto("/dogmania-painel");
    await expect(page.getByRole("listitem", { name: "Areia sanitária" })).toBeVisible();
    await page.getByRole("button", { name: "Excluir Ração Premium 15 kg" }).click();
    await expect(page.getByRole("group", { name: "Excluir o produto Ração Premium 15 kg" })).toBeVisible();
    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);
  });
});
