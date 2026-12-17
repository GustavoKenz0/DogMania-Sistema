import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AreaAdmin } from "../AreaAdmin";
import { dataEmBrasilia } from "./historicoApi";
import type { PaginaAuditoria, RegistroAuditoria } from "./historicoApi";

/**
 * F14 — tela de Histórico (frontend do Lote 2C). A API é simulada no formato do contrato
 * congelado (PaginaAuditoria); o backend da rota vem na fase seguinte.
 */

function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-123",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

const CAES = "c0000000-0000-4000-8000-000000000001";
const PRODUTO = "a0000000-0000-4000-8000-000000000001";

function registro(parcial: Partial<RegistroAuditoria> = {}): RegistroAuditoria {
  return {
    id: crypto.randomUUID(),
    ocorrido_em: "2026-12-16T17:30:00Z",
    conta_papel: "ADMIN",
    acao: "edicao",
    tipo_item: "categoria",
    item_id: CAES,
    item_nome: "Cachorros",
    antes: { nome: "Cães" },
    depois: { nome: "Cachorros" },
    ...parcial,
  };
}

function pagina(itens: RegistroAuditoria[], extra: Partial<PaginaAuditoria> = {}): PaginaAuditoria {
  return { itens, total: itens.length, pagina: 1, tamanho: 24, total_paginas: 1, ...extra };
}

type Tratador = (url: URL) => Response | Promise<Response>;

function simularApi(auditoria: Tratador) {
  const consultas: URL[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada) => {
    const url = new URL(String(entrada), "http://localhost");
    // O vencimento acompanha o relógio (também o controlado nos testes da meia-noite).
    if (url.pathname === "/api/admin/sessao") {
      return json(200, { ...SESSAO, expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() });
    }
    if (url.pathname === "/api/admin/auditoria") {
      consultas.push(url);
      return auditoria(url);
    }
    throw new Error(`rota não simulada: ${url.pathname}`);
  });
  return consultas;
}

function Endereco() {
  const local = useLocation();
  return <output data-testid="endereco">{local.pathname + local.search}</output>;
}

function abrir(caminho = "/dogmania-painel/historico") {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route
          path="/dogmania-painel/*"
          element={
            <>
              <AreaAdmin />
              <Endereco />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const endereco = () => screen.getByTestId("endereco").textContent;

function diasAtras(n: number): string {
  return dataEmBrasilia(new Date(Date.now() - n * 24 * 60 * 60 * 1000));
}

describe("histórico (F14): conteúdo de cada registro (RN-38)", () => {
  it("mostra ação, item, quem, quando (Brasília) e só o que mudou", async () => {
    simularApi(() => json(200, pagina([registro()])));
    abrir();
    const item = await screen.findByRole("article", { name: "Edição · Categoria: Cachorros" });
    expect(within(item).getByText("16/12/2026, 14:30")).toHaveAttribute(
      "dateTime",
      "2026-12-16T17:30:00Z",
    );
    expect(item).toHaveTextContent("Conta ADMIN");
    const linha = within(item).getByRole("row", { name: /Nome/ });
    expect(within(linha).getByRole("cell", { name: "Cães" })).toBeInTheDocument();
    expect(within(linha).getByRole("cell", { name: "Cachorros" })).toBeInTheDocument();
    expect(document.title).toBe("Histórico — Painel Dogmania");
    expect(screen.getByRole("link", { name: "Voltar ao painel" })).toHaveAttribute(
      "href",
      "/dogmania-painel",
    );
  });

  it("sem botões de editar ou apagar registros", async () => {
    simularApi(() => json(200, pagina([registro()])));
    abrir();
    const item = await screen.findByRole("article");
    const botoes = within(item).queryAllByRole("button").map((b) => b.textContent ?? "");
    expect(botoes.some((t) => /editar|excluir|apagar/i.test(t))).toBe(false);
  });

  it("cadastro e exclusão marcam o lado sem valor; SUPER_ADMIN aparece", async () => {
    simularApi(() =>
      json(
        200,
        pagina([
          registro({
            acao: "criacao",
            tipo_item: "produto",
            item_id: PRODUTO,
            item_nome: "Ração Premium",
            antes: null,
            depois: { nome: "Ração Premium", disponibilidade: "a_venda" },
          }),
          registro({
            acao: "exclusao",
            conta_papel: "SUPER_ADMIN",
            tipo_item: "subcategoria",
            item_nome: "Perfumes",
            antes: { nome: "Perfumes" },
            depois: null,
          }),
        ]),
      ),
    );
    abrir();
    const criado = await screen.findByRole("article", { name: "Cadastro · Produto: Ração Premium" });
    const disp = within(criado).getByRole("row", { name: /Disponibilidade/ });
    expect(disp).toHaveTextContent("(sem valor)");
    expect(disp).toHaveTextContent("À venda");
    const excluido = screen.getByRole("article", { name: "Exclusão · Subcategoria: Perfumes" });
    expect(excluido).toHaveTextContent("Conta SUPER_ADMIN");
  });

  it("conteúdo do servidor aparece como texto, nunca como HTML", async () => {
    const malicioso = '<img src=x onerror="alert(1)">';
    simularApi(() =>
      json(200, pagina([registro({ item_nome: malicioso, depois: { nome: malicioso } })])),
    );
    const { container } = abrir();
    expect(await screen.findAllByText(malicioso)).not.toHaveLength(0);
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("histórico (F14): estados", () => {
  it("carregando, depois o conteúdo", async () => {
    let liberar: () => void = () => {};
    const resposta = new Promise<void>((r) => (liberar = r));
    simularApi(async () => {
      await resposta;
      return json(200, pagina([registro()]));
    });
    abrir();
    expect(await screen.findByText("Carregando o histórico…")).toBeInTheDocument();
    liberar();
    expect(await screen.findByRole("article")).toBeInTheDocument();
  });

  it("vazio é diferente de falha", async () => {
    simularApi(() => json(200, pagina([])));
    abrir();
    expect(await screen.findByText("Nenhuma alteração nos últimos 14 dias.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falha do servidor não vira lista vazia e permite tentar de novo", async () => {
    let vezes = 0;
    simularApi(() => {
      vezes += 1;
      return vezes === 1
        ? json(501, { codigo: "nao_implementado", mensagem: "x", campos: [] })
        : json(200, pagina([registro()]));
    });
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível carregar");
    expect(screen.queryByText(/Nenhuma alteração/)).toBeNull();
    await userEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("article")).toBeInTheDocument();
    // O botão some: o foco vai para o título da página, não se perde.
    expect(screen.getByRole("heading", { name: "Histórico de alterações", level: 1 })).toHaveFocus();
  });

  it("serviço fora do ar mostra indisponível", async () => {
    simularApi(() => json(503, { codigo: "indisponivel", mensagem: "x", campos: [] }));
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("O servidor da loja não respondeu agora.");
    expect(alerta).not.toHaveTextContent(/WhatsApp/);
  });

  it("401 devolve o login (RN-44)", async () => {
    simularApi(() => json(401, { codigo: "nao_autenticado", mensagem: "x", campos: [] }));
    abrir();
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Histórico de alterações" })).toBeNull();
  });
});

describe("histórico (F14): filtros e paginação", () => {
  it("filtra por período, ação e tipo de item e guarda no endereço", async () => {
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir();
    await screen.findByRole("article");
    const de = diasAtras(5);
    const ate = diasAtras(2);
    fireEvent.change(screen.getByLabelText("De"), { target: { value: de } });
    fireEvent.change(screen.getByLabelText("Até"), { target: { value: ate } });
    await userEvent.selectOptions(screen.getByLabelText("Ação"), "edicao");
    await userEvent.selectOptions(screen.getByLabelText("Tipo de item"), "categoria");
    await userEvent.click(screen.getByRole("button", { name: "Filtrar" }));

    await waitFor(() => expect(consultas).toHaveLength(2));
    const params = new URLSearchParams(consultas[1]?.search);
    expect(params.get("inicio")).toBe(`${de}T00:00:00-03:00`);
    expect(params.get("fim")).toBe(`${ate}T23:59:59.999-03:00`);
    expect(params.get("acao")).toBe("edicao");
    expect(params.get("tipo_item")).toBe("categoria");
    expect(params.get("pagina")).toBe("1");
    expect(endereco()).toBe(
      `/dogmania-painel/historico?de=${de}&ate=${ate}&acao=edicao&tipo=categoria`,
    );
    // O formulário é refeito com os novos valores: o foco não pode se perder.
    expect(screen.getByRole("heading", { name: "Resultado" })).toHaveFocus();
  });

  it("período invertido mostra erro no campo e não consulta", async () => {
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir();
    await screen.findByRole("article");
    fireEvent.change(screen.getByLabelText("De"), { target: { value: diasAtras(1) } });
    fireEvent.change(screen.getByLabelText("Até"), { target: { value: diasAtras(3) } });
    await userEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByLabelText("De")).toHaveAccessibleDescription(
      "A data inicial precisa ser igual ou anterior à final.",
    );
    expect(consultas).toHaveLength(1);
  });

  it("abrir o endereço com filtros já consulta com eles (recarregar preserva)", async () => {
    const consultas = simularApi(() => json(200, pagina([])));
    abrir("/dogmania-painel/historico?acao=exclusao&tipo=produto&pagina=2&acao2=x");
    expect(
      await screen.findByText("Nenhuma alteração encontrada com esses filtros."),
    ).toBeInTheDocument();
    const params = new URLSearchParams(consultas[0]?.search);
    expect(params.get("acao")).toBe("exclusao");
    expect(params.get("tipo_item")).toBe("produto");
    expect(params.get("pagina")).toBe("2");
    expect(screen.getByLabelText("Ação")).toHaveValue("exclusao");
  });

  it("filtros inválidos no endereço são ignorados sem erro", async () => {
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir("/dogmania-painel/historico?acao=apagar&pagina=-3&item=xyz&de=2020-01-01");
    await screen.findByRole("article");
    expect([...(consultas[0]?.searchParams.keys() ?? [])]).toEqual(["pagina"]);
  });

  it("ver o histórico de um item e voltar a todos", async () => {
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir();
    const item = await screen.findByRole("article");
    await userEvent.click(within(item).getByRole("button", { name: /Ver histórico deste item/ }));
    await waitFor(() => expect(consultas).toHaveLength(2));
    expect(consultas[1]?.searchParams.get("item_id")).toBe(CAES);
    expect(await screen.findByText("Mostrando só o histórico de: Cachorros")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ver todos os itens" }));
    await waitFor(() => expect(consultas).toHaveLength(3));
    expect(consultas[2]?.searchParams.get("item_id")).toBeNull();
  });

  it("limpar filtros volta à consulta sem filtros", async () => {
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir("/dogmania-painel/historico?acao=edicao");
    await screen.findByRole("article");
    await userEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(consultas).toHaveLength(2));
    expect(consultas[1]?.searchParams.get("acao")).toBeNull();
    expect(endereco()).toBe("/dogmania-painel/historico");
  });

  it("paginação preserva os filtros e leva o foco ao resultado", async () => {
    const consultas = simularApi((url) => {
      const n = Number(url.searchParams.get("pagina"));
      return json(
        200,
        pagina([registro({ item_nome: `Item da página ${n}` })], {
          total: 30,
          pagina: n,
          total_paginas: 2,
        }),
      );
    });
    abrir("/dogmania-painel/historico?acao=edicao");
    await screen.findByRole("heading", { name: /Item da página 1/ });
    expect(screen.getByText("30 alterações encontradas")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Páginas do histórico" });
    expect(within(nav).getByText("Página 1 de 2")).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Anterior" })).toBeDisabled();
    await userEvent.click(within(nav).getByRole("button", { name: "Próxima" }));
    await screen.findByRole("heading", { name: /Item da página 2/ });
    expect(consultas.at(-1)?.searchParams.get("acao")).toBe("edicao");
    expect(endereco()).toBe("/dogmania-painel/historico?acao=edicao&pagina=2");
    expect(screen.getByRole("heading", { name: "Resultado" })).toHaveFocus();
  });
});

const NOVO_DIA = "2026-12-17";
const ANTES_DA_MEIA_NOITE = new Date("2026-12-17T02:55:00Z"); // 16/12 23:55 em Brasília
const DEPOIS_DA_MEIA_NOITE = new Date("2026-12-17T03:05:00Z"); // 17/12 00:05 em Brasília

describe("revisão: virada do dia em Brasília (bloqueante)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function relogioEm(instante: Date) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(instante);
  }

  it("aberta às 23:55, filtrar o novo dia às 00:05 consulta com o período", async () => {
    relogioEm(ANTES_DA_MEIA_NOITE);
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir();
    await screen.findByRole("article");
    vi.setSystemTime(DEPOIS_DA_MEIA_NOITE);
    fireEvent.change(screen.getByLabelText("De"), { target: { value: NOVO_DIA } });
    fireEvent.change(screen.getByLabelText("Até"), { target: { value: NOVO_DIA } });
    await userEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    await waitFor(() => expect(consultas).toHaveLength(2));
    expect(consultas[1]?.searchParams.get("inicio")).toBe(`${NOVO_DIA}T00:00:00-03:00`);
    expect(consultas[1]?.searchParams.get("fim")).toBe(`${NOVO_DIA}T23:59:59.999-03:00`);
    expect(endereco()).toBe(`/dogmania-painel/historico?de=${NOVO_DIA}&ate=${NOVO_DIA}`);
  });

  it("depois da meia-noite, um início que saiu da janela dá erro no campo, sem consultar", async () => {
    relogioEm(ANTES_DA_MEIA_NOITE);
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir("/dogmania-painel/historico?de=2026-12-02");
    await screen.findByRole("article");
    expect(consultas[0]?.searchParams.get("inicio")).toBe("2026-12-02T00:00:00-03:00");
    vi.setSystemTime(DEPOIS_DA_MEIA_NOITE);
    await userEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByLabelText("De")).toHaveAccessibleDescription(
      "O histórico guarda só os últimos 14 dias (desde 03/12/2026).",
    );
    expect(consultas).toHaveLength(1);
  });

  it("período do endereço que deixou de valer é avisado, nunca descartado em silêncio", async () => {
    relogioEm(ANTES_DA_MEIA_NOITE);
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir("/dogmania-painel/historico?de=2026-12-02");
    const item = await screen.findByRole("article");
    vi.setSystemTime(DEPOIS_DA_MEIA_NOITE);
    await userEvent.click(within(item).getByRole("button", { name: /Ver histórico deste item/ }));
    await waitFor(() => expect(consultas).toHaveLength(2));
    expect(consultas[1]?.searchParams.get("inicio")).toBeNull();
    expect(
      screen.getByText(
        "O período do endereço foi ignorado: o histórico guarda só os últimos 14 dias e as datas precisam existir.",
      ),
    ).toBeInTheDocument();
  });
});

describe("revisão: demais apontamentos do histórico", () => {
  it("data fora dos 14 dias pela tela dá erro e não consulta", async () => {
    const consultas = simularApi(() => json(200, pagina([registro()])));
    abrir();
    await screen.findByRole("article");
    fireEvent.change(screen.getByLabelText("De"), { target: { value: diasAtras(20) } });
    await userEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByLabelText("De")).toHaveAccessibleDescription(/últimos 14 dias/);
    expect(screen.getByLabelText("De")).toHaveFocus();
    expect(consultas).toHaveLength(1);
  });

  it("troca rápida: só a resposta da última consulta aparece", async () => {
    let liberarPagina2: () => void = () => {};
    const pagina2 = new Promise<void>((r) => (liberarPagina2 = r));
    simularApi(async (url) => {
      const n = Number(url.searchParams.get("pagina"));
      if (n === 2) {
        await pagina2;
        return json(200, pagina([registro({ item_nome: "Resposta antiga" })], { pagina: 2, total: 30, total_paginas: 2 }));
      }
      const acao = url.searchParams.get("acao") ?? "todas";
      return json(200, pagina([registro({ item_nome: `Página 1 · ${acao}` })], { total: 30, total_paginas: 2 }));
    });
    abrir();
    await screen.findByRole("heading", { name: /Página 1 · todas/ });
    await userEvent.click(screen.getByRole("button", { name: "Próxima" }));
    await userEvent.selectOptions(screen.getByLabelText("Ação"), "exclusao");
    await userEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    await screen.findByRole("heading", { name: /Página 1 · exclusao/ });
    liberarPagina2();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText("Resposta antiga", { exact: false })).toBeNull();
    expect(screen.getByRole("heading", { name: /Página 1 · exclusao/ })).toBeInTheDocument();
  });

  it("página além do total oferece ir para a página 1 mantendo os filtros", async () => {
    const consultas = simularApi((url) =>
      url.searchParams.get("pagina") === "5"
        ? json(200, pagina([], { total: 3, pagina: 5, total_paginas: 1 }))
        : json(200, pagina([registro()])),
    );
    abrir("/dogmania-painel/historico?acao=edicao&pagina=5");
    await userEvent.click(await screen.findByRole("button", { name: "Ir para a página 1" }));
    await screen.findByRole("article");
    expect(consultas.at(-1)?.searchParams.get("pagina")).toBe("1");
    expect(consultas.at(-1)?.searchParams.get("acao")).toBe("edicao");
    expect(endereco()).toBe("/dogmania-painel/historico?acao=edicao");
  });

  it("resposta 200 malformada é falha, não carregando para sempre", async () => {
    simularApi(() => json(200, { foo: 1 }));
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar");
  });

  it("ação desconhecida não busca rótulo no protótipo", async () => {
    simularApi(() => json(200, pagina([registro({ acao: "constructor" as RegistroAuditoria["acao"] })])));
    abrir();
    expect(
      await screen.findByRole("article", { name: "constructor · Categoria: Cachorros" }),
    ).toBeInTheDocument();
  });

  it("a tabela rolável tem nome e recebe foco pelo teclado", async () => {
    simularApi(() => json(200, pagina([registro()])));
    abrir();
    const rolagem = await screen.findByRole("region", { name: "Valores antes e depois: Cachorros" });
    expect(rolagem).toHaveAttribute("tabindex", "0");
  });
});
