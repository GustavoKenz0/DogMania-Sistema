import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * F14 (Histórico) e F15 (Alertas) pela tela — caixa preta do frontend. As rotas
 * GET /api/admin/auditoria e GET /api/admin/alertas são simuladas no formato do contrato
 * congelado (docs/api/openapi-v0.json); o backend delas vem na fase seguinte.
 */
const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-e2e",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

const CAES = "c0000000-0000-4000-8000-000000000001";
const RACAO = "a0000000-0000-4000-8000-000000000001";

function registros() {
  const agora = Date.now();
  const horas = (n: number) => new Date(agora - n * 60 * 60 * 1000).toISOString();
  return [
    {
      id: "10000000-0000-4000-8000-000000000001",
      ocorrido_em: horas(1),
      conta_papel: "ADMIN",
      acao: "edicao",
      tipo_item: "categoria",
      item_id: CAES,
      item_nome: "Cachorros",
      antes: { nome: "Cães" },
      depois: { nome: "Cachorros" },
    },
    {
      id: "10000000-0000-4000-8000-000000000002",
      ocorrido_em: horas(2),
      conta_papel: "SUPER_ADMIN",
      acao: "disponibilidade",
      tipo_item: "produto",
      item_id: RACAO,
      item_nome: "Ração Premium 15 kg",
      antes: { disponibilidade: "a_venda" },
      depois: { disponibilidade: "sem_estoque" },
    },
    {
      id: "10000000-0000-4000-8000-000000000003",
      ocorrido_em: horas(3),
      conta_papel: "ADMIN",
      acao: "criacao",
      tipo_item: "produto",
      item_id: RACAO,
      item_nome: "Ração Premium 15 kg",
      antes: null,
      depois: { nome: "Ração Premium 15 kg", preco: "199.90", disponibilidade: "a_venda" },
    },
  ];
}

async function simularHistorico(page: Page) {
  const consultas: URLSearchParams[] = [];
  await page.route("**/api/admin/sessao", (rota) => rota.fulfill({ json: SESSAO }));
  await page.route("**/api/admin/auditoria**", (rota) => {
    const params = new URL(rota.request().url()).searchParams;
    consultas.push(params);
    const itens = registros().filter(
      (r) =>
        (!params.get("acao") || r.acao === params.get("acao")) &&
        (!params.get("tipo_item") || r.tipo_item === params.get("tipo_item")) &&
        (!params.get("item_id") || r.item_id === params.get("item_id")),
    );
    return rota.fulfill({
      json: { itens, total: itens.length, pagina: 1, tamanho: 24, total_paginas: 1 },
    });
  });
  return consultas;
}

async function simularAlertas(page: Page, corpo: unknown) {
  await page.route("**/api/admin/sessao", (rota) => rota.fulfill({ json: SESSAO }));
  await page.route("**/api/admin/alertas", (rota) => rota.fulfill({ json: corpo }));
}

const PAINEL_FALHA = {
  estado: "falha",
  verificado_em: new Date().toISOString(),
  eventos: [
    {
      id: "e0000000-0000-4000-8000-000000000001",
      tipo: "recuperacao",
      componente: "backup",
      ocorrido_em: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      descricao: "A cópia de segurança voltou a ser gerada.",
      email_enviado: true,
    },
    {
      id: "e0000000-0000-4000-8000-000000000002",
      tipo: "falha",
      componente: "banco",
      ocorrido_em: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      descricao: "Banco de dados inacessível.",
      email_enviado: false,
    },
  ],
};

test.describe("F14: histórico de alterações", () => {
  test("lista com quem, quando, ação, item e antes/depois legível", async ({ page }) => {
    await simularHistorico(page);
    await page.goto("/dogmania-painel/historico");
    await expect(
      page.getByRole("heading", { name: "Histórico de alterações", level: 1 }),
    ).toBeVisible();
    const edicao = page.getByRole("article", { name: "Edição · Categoria: Cachorros" });
    await expect(edicao).toContainText("Conta ADMIN");
    await expect(edicao.getByRole("row", { name: /Nome/ })).toContainText("Cães");
    await expect(edicao.getByRole("row", { name: /Nome/ })).toContainText("Cachorros");
    const disponibilidade = page.getByRole("article", {
      name: "Mudança de disponibilidade · Produto: Ração Premium 15 kg",
    });
    await expect(disponibilidade).toContainText("À venda");
    await expect(disponibilidade).toContainText("Sem estoque");
    await expect(disponibilidade).toContainText("Conta SUPER_ADMIN");
    const cadastro = page.getByRole("article", { name: "Cadastro · Produto: Ração Premium 15 kg" });
    await expect(cadastro).toContainText("R$ 199,90");
    await expect(cadastro).toContainText("(sem valor)");
    await expect(page.getByText(/"nome"|\{/)).toHaveCount(0);
  });

  test("filtrar por ação e tipo, recarregar e ver o histórico de um item", async ({ page }) => {
    const consultas = await simularHistorico(page);
    await page.goto("/dogmania-painel/historico");
    await page.getByLabel("Ação", { exact: true }).selectOption("edicao");
    await page.getByLabel("Tipo de item").selectOption("categoria");
    await page.getByRole("button", { name: "Filtrar" }).click();
    await expect(page).toHaveURL(/\/dogmania-painel\/historico\?acao=edicao&tipo=categoria$/);
    await expect(page.getByRole("article")).toHaveCount(1);
    expect(consultas.at(-1)?.get("acao")).toBe("edicao");
    expect(consultas.at(-1)?.get("tipo_item")).toBe("categoria");

    await page.reload();
    await expect(page.getByLabel("Ação", { exact: true })).toHaveValue("edicao");
    await expect(page.getByRole("article")).toHaveCount(1);

    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(page.getByRole("article")).toHaveCount(3);
    await page
      .getByRole("article", { name: "Cadastro · Produto: Ração Premium 15 kg" })
      .getByRole("button", { name: /Ver histórico deste item/ })
      .click();
    await expect(page.getByText("Mostrando só o histórico de: Ração Premium 15 kg")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(2);
    expect(consultas.at(-1)?.get("item_id")).toBe(RACAO);
  });

  test("falha do servidor não vira lista vazia", async ({ page }) => {
    await page.route("**/api/admin/sessao", (rota) => rota.fulfill({ json: SESSAO }));
    await page.route("**/api/admin/auditoria**", (rota) =>
      rota.fulfill({
        status: 501,
        json: { codigo: "nao_implementado", mensagem: "x", campos: [] },
      }),
    );
    await page.goto("/dogmania-painel/historico");
    await expect(page.getByRole("alert")).toContainText("Não foi possível carregar");
    await expect(page.getByText(/Nenhuma alteração/)).toHaveCount(0);
  });

  test("sem violações de acessibilidade (WCAG AA)", async ({ page }) => {
    await simularHistorico(page);
    await page.goto("/dogmania-painel/historico");
    await expect(page.getByRole("article")).toHaveCount(3);
    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);
  });
});

test.describe("F15: alertas operacionais", () => {
  test("falha em aberto com eventos de falha e recuperação", async ({ page }) => {
    await simularAlertas(page, PAINEL_FALHA);
    await page.goto("/dogmania-painel/alertas");
    const situacao = page.getByRole("region", { name: "Situação atual" });
    await expect(situacao.getByRole("heading", { name: "Falha detectada" })).toBeVisible();
    await expect(situacao).toContainText("Última verificação:");
    const eventos = page.getByRole("list", { name: "Eventos recentes" }).getByRole("listitem");
    await expect(eventos).toHaveCount(2);
    await expect(eventos.first()).toContainText("Falha · Banco de dados");
    await expect(eventos.first()).toContainText("E-mail não enviado");
    await expect(eventos.last()).toContainText("Recuperação · Cópia de segurança");
  });

  test("não configurado orienta sem expor segredos", async ({ page }) => {
    await simularAlertas(page, { estado: "nao_configurado", verificado_em: null, eventos: [] });
    await page.goto("/dogmania-painel/alertas");
    const situacao = page.getByRole("region", { name: "Situação atual" });
    await expect(
      situacao.getByRole("heading", { name: "Monitoramento não configurado" }),
    ).toBeVisible();
    await expect(situacao).toContainText("quem cuida da hospedagem");
    await expect(situacao).not.toContainText("@");
    await expect(page.getByText("Nenhuma falha ou recuperação registrada.")).toBeVisible();
  });

  test("resposta ambígua aparece como situação desconhecida", async ({ page }) => {
    await simularAlertas(page, { estado: "normal", verificado_em: null, eventos: [] });
    await page.goto("/dogmania-painel/alertas");
    await expect(page.getByRole("heading", { name: "Situação desconhecida" })).toBeVisible();
  });

  test("sem violações de acessibilidade (WCAG AA)", async ({ page }) => {
    await simularAlertas(page, PAINEL_FALHA);
    await page.goto("/dogmania-painel/alertas");
    await expect(page.getByRole("heading", { name: "Falha detectada" })).toBeVisible();
    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);
  });
});
