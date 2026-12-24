import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { avisarMudancaCatalogo, canalCatalogo } from "../../../sincronizacao/canalCatalogo";
import { AreaAdmin } from "../../AreaAdmin";
import { MENSAGEM_CSRF, MENSAGEM_INCERTO, MENSAGEM_NAO_EXISTE } from "./acoes";
import type { PaginaProdutosAdmin, ProdutoAdmin } from "./produtosAdminApi";

// RF-COM-04: o aviso entre abas é espionado; o resto do canal segue o real.
vi.mock("../../../sincronizacao/canalCatalogo", async (original) => ({
  ...(await original<typeof import("../../../sincronizacao/canalCatalogo")>()),
  avisarMudancaCatalogo: vi.fn(),
}));
const aviso = vi.mocked(avisarMudancaCatalogo);
beforeEach(() => aviso.mockClear());

type Tratador = (corpo: unknown, url: URL, cabecalhos: Headers) => Response | Promise<Response>;

function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
const semCorpo = () => new Response(null, { status: 204 });
const erro = (status: number, codigo: string, mensagem: string) =>
  json(status, { codigo, mensagem, campos: [] });

const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-123",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

const RACAO = "a0000000-0000-4000-8000-000000000001";
const OSSO = "a0000000-0000-4000-8000-000000000002";
const AREIA = "a0000000-0000-4000-8000-000000000003";

function produto(
  id: string,
  nome: string,
  disponibilidade: "a_venda" | "sem_estoque",
  extra: Partial<ProdutoAdmin> = {},
): ProdutoAdmin {
  return {
    id,
    nome,
    preco: "189.9",
    categoria: { id: "c0000000-0000-4000-8000-000000000001", nome: "Cães" },
    subcategoria: { id: "50000000-0000-4000-8000-000000000001", nome: "Ração" },
    subcategoria_legada: null,
    selo: null,
    imagem_url: `https://cdn.exemplo.com/${id}.webp`,
    imagem: { tipo: "url", url: `https://cdn.exemplo.com/${id}.webp` },
    imagens_extras: [],
    fotos_extras: [],
    descricao: "Descrição.",
    disponibilidade,
    criado_em: "2026-12-10T10:00:00Z",
    atualizado_em: "2026-12-10T10:00:00Z",
    ...extra,
  };
}

function pagina(itens: ProdutoAdmin[], extra: Partial<PaginaProdutosAdmin> = {}): PaginaProdutosAdmin {
  const aVenda = itens.filter((p) => p.disponibilidade === "a_venda").length;
  return {
    itens,
    total: itens.length,
    pagina: 1,
    tamanho: 24,
    total_paginas: itens.length ? 1 : 0,
    contagem: { todos: itens.length, a_venda: aVenda, sem_estoque: itens.length - aVenda, promocao: 0 },
    ...extra,
  };
}

function tresProdutos() {
  return [
    produto(RACAO, "Ração Premium 15 kg", "a_venda", { selo: "Oferta" }),
    produto(OSSO, "Osso de couro", "sem_estoque", {
      preco: "12.5",
      subcategoria: null,
      categoria: { id: "c0000000-0000-4000-8000-000000000009", nome: "Brinquedos" },
    }),
    produto(AREIA, "Areia sanitária", "a_venda", {
      preco: "1299.9",
      categoria: { id: "c0000000-0000-4000-8000-000000000002", nome: "Gatos" },
      subcategoria: { id: "50000000-0000-4000-8000-000000000009", nome: "Higiene" },
    }),
  ];
}

function simularApi(rotas: Record<string, Tratador | Tratador[]>) {
  const chamadas: { chave: string; url: URL; corpo: unknown; cabecalhos: Headers }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = new URL(String(entrada), "http://localhost");
    const chave = `${init?.method ?? "GET"} ${url.pathname}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    const cabecalhos = new Headers(init?.headers);
    chamadas.push({ chave, url, corpo, cabecalhos });
    const tratador = chave === "GET /api/admin/sessao" ? () => json(200, SESSAO) : rotas[chave];
    if (!tratador) throw new Error(`rota não simulada: ${chave}`);
    const proximo = Array.isArray(tratador)
      ? tratador.length > 1
        ? tratador.shift()
        : tratador[0]
      : tratador;
    if (!proximo) throw new Error(`fila vazia: ${chave}`);
    return proximo(corpo, url, cabecalhos);
  });
  return chamadas;
}

const leituras = (chamadas: ReturnType<typeof simularApi>) =>
  chamadas.filter((c) => c.chave === "GET /api/admin/produtos");

function Endereco() {
  const local = useLocation();
  return (
    <>
      <span data-testid="endereco">{`${local.pathname}${local.search}`}</span>
      <span data-testid="estado-navegacao">{JSON.stringify(local.state ?? null)}</span>
    </>
  );
}

function abrir(caminho: string | { pathname: string; search?: string; state?: unknown } = "/dogmania-painel") {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/dogmania-painel/*" element={<AreaAdmin />} />
      </Routes>
      <Endereco />
    </MemoryRouter>,
  );
}

const item = (nome: string) => screen.getByRole("listitem", { name: nome });
const LISTA = "GET /api/admin/produtos";
const DISP = (id: string) => `PUT /api/admin/produtos/${id}/disponibilidade`;
const EXCLUIR = (id: string) => `DELETE /api/admin/produtos/${id}`;

describe("painel principal (F08): cabeçalho e navegação", () => {
  it("mantém a sessão e Sair, e leva às telas do painel", async () => {
    simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir();
    expect(await screen.findByRole("heading", { name: "Painel da loja", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
    const secoes = screen.getByRole("navigation", { name: "Seções do painel" });
    const destinos: [string, string][] = [
      ["Novo produto", "/dogmania-painel/produtos/novo"],
      ["Categorias e subcategorias", "/dogmania-painel/categorias"],
      ["Histórico", "/dogmania-painel/historico"],
      ["Alertas", "/dogmania-painel/alertas"],
    ];
    for (const [nome, href] of destinos) {
      expect(within(secoes).getByRole("link", { name: nome })).toHaveAttribute("href", href);
    }
  });
});

describe("aviso do formulário de produto (integração com o 2B, RN-37)", () => {
  it("mostra o aviso vindo do formulário, anuncia, foca e limpa o estado da navegação", async () => {
    simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir({
      pathname: "/dogmania-painel",
      search: "?busca=osso",
      state: { aviso: 'Produto "Osso de couro" cadastrado.' },
    });
    const aviso = await screen.findByText('Produto "Osso de couro" cadastrado.');
    expect(aviso).toHaveAttribute("role", "status");
    expect(aviso).toHaveFocus();
    // O estado sai da entrada do histórico (recarregar não repete o aviso) e o endereço fica igual.
    await waitFor(() => expect(screen.getByTestId("estado-navegacao")).toHaveTextContent("null"));
    expect(screen.getByTestId("endereco")).toHaveTextContent("/dogmania-painel?busca=osso");
    expect(screen.getByText('Produto "Osso de couro" cadastrado.')).toBeInTheDocument();
  });

  it.each([{ aviso: 42 }, { aviso: "" }, "texto", null])("estado sem aviso válido (%j) não mostra nada", async (state) => {
    simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir({ pathname: "/dogmania-painel", state });
    await screen.findByRole("listitem", { name: "Osso de couro" });
    expect(document.querySelector(".aviso--sucesso")).toBeNull();
  });

  it("trocar de filtro esconde o aviso", async () => {
    simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir({ pathname: "/dogmania-painel", state: { aviso: "Produto salvo." } });
    expect(await screen.findByText("Produto salvo.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Sem estoque/ }));
    expect(screen.queryByText("Produto salvo.")).not.toBeInTheDocument();
  });
});

describe("lista administrativa (F08): conteúdo e estados", () => {
  it("mostra imagem, nome, categoria, preço, estado em texto, selo e as ações", async () => {
    simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir();
    const racao = await screen.findByRole("listitem", { name: "Ração Premium 15 kg" });
    expect(within(racao).getByText("Cães › Ração")).toBeInTheDocument();
    expect(within(racao).getByText("R$ 189,90")).toBeInTheDocument();
    expect(within(racao).getByText("À venda")).toBeInTheDocument();
    expect(within(racao).getByText("Oferta")).toBeInTheDocument();
    expect(racao.querySelector("img")).toHaveAttribute("src", `https://cdn.exemplo.com/${RACAO}.webp`);
    expect(within(racao).getByRole("link", { name: "Editar Ração Premium 15 kg" })).toHaveAttribute(
      "href",
      `/dogmania-painel/produtos/${RACAO}/editar`,
    );
    expect(
      within(racao).getByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    ).toBeInTheDocument();
    expect(within(racao).getByRole("button", { name: "Excluir Ração Premium 15 kg" })).toBeInTheDocument();

    const osso = item("Osso de couro");
    expect(within(osso).getByText("Brinquedos")).toBeInTheDocument();
    expect(within(osso).getByText("Sem estoque")).toBeInTheDocument();
    expect(within(osso).getByRole("switch", { name: "Em estoque: Osso de couro", checked: false })).toBeInTheDocument();
    expect(within(item("Areia sanitária")).getByText("R$ 1.299,90")).toBeInTheDocument();
  });

  it("mostra a subcategoria legada quando não há subcategoria atual", async () => {
    simularApi({
      [LISTA]: () =>
        json(200, pagina([produto(RACAO, "Coleira", "a_venda", { subcategoria: null, subcategoria_legada: "Acessórios" })])),
    });
    abrir();
    const coleira = await screen.findByRole("listitem", { name: "Coleira" });
    expect(within(coleira).getByText("Cães › Acessórios")).toBeInTheDocument();
  });

  it("contagens no filtro vêm do servidor (RF-ADM-04)", async () => {
    simularApi({
      [LISTA]: () =>
        json(200, pagina(tresProdutos(), { contagem: { todos: 40, a_venda: 31, sem_estoque: 9, promocao: 0 } })),
    });
    abrir();
    await screen.findByRole("listitem", { name: "Osso de couro" });
    const filtro = await screen.findByRole("group", { name: "Filtrar produtos" });
    expect(within(filtro).getByRole("button", { name: "Todos (40)" })).toHaveAttribute("aria-pressed", "true");
    expect(within(filtro).getByRole("button", { name: "À venda (31)" })).toHaveAttribute("aria-pressed", "false");
    expect(within(filtro).getByRole("button", { name: "Sem estoque (9)" })).toBeInTheDocument();
  });

  it("carregando, depois o conteúdo", async () => {
    let liberar: () => void = () => {};
    const espera = new Promise<void>((r) => (liberar = r));
    simularApi({
      [LISTA]: async () => {
        await espera;
        return json(200, pagina(tresProdutos()));
      },
    });
    abrir();
    expect(await screen.findByText("Carregando produtos…")).toBeInTheDocument();
    liberar();
    expect(await screen.findByRole("listitem", { name: "Osso de couro" })).toBeInTheDocument();
  });

  it("nenhum produto cadastrado convida a cadastrar", async () => {
    simularApi({ [LISTA]: () => json(200, pagina([])) });
    abrir();
    expect(await screen.findByText("Nenhum produto cadastrado ainda.")).toBeInTheDocument();
    const produtos = screen.getByRole("region", { name: "Produtos" });
    expect(within(produtos).getByRole("link", { name: "Cadastrar o primeiro produto" })).toHaveAttribute(
      "href",
      "/dogmania-painel/produtos/novo",
    );
  });

  it("busca sem resultado é diferente de catálogo vazio e oferece limpar", async () => {
    const chamadas = simularApi({
      [LISTA]: [
        () => json(200, { ...pagina([]), contagem: { todos: 0, a_venda: 0, sem_estoque: 0, promocao: 0 } }),
        () => json(200, pagina(tresProdutos())),
      ],
    });
    abrir("/dogmania-painel?busca=zebra&disponibilidade=sem_estoque");
    expect(await screen.findByText("Nenhum produto encontrado com esta busca e filtro.")).toBeInTheDocument();
    expect(screen.queryByText("Nenhum produto cadastrado ainda.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Limpar busca e filtro" }));
    expect(await screen.findByRole("listitem", { name: "Osso de couro" })).toBeInTheDocument();
    expect(screen.getByTestId("endereco")).toHaveTextContent(/^\/dogmania-painel$/);
    expect(leituras(chamadas)[1]?.url.search).toBe("?disponibilidade=todos&pagina=1");
  });

  it("falha não vira lista vazia e permite tentar de novo", async () => {
    simularApi({
      [LISTA]: [() => erro(422, "dados_invalidos", "Inválido."), () => json(200, pagina(tresProdutos()))],
    });
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível carregar. Tente novamente.");
    expect(screen.queryByText("Nenhum produto cadastrado ainda.")).not.toBeInTheDocument();
    await userEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("listitem", { name: "Ração Premium 15 kg" })).toBeInTheDocument();
  });

  it("serviço fora do ar mostra indisponível", async () => {
    simularApi({ [LISTA]: () => erro(503, "servico_indisponivel", "Fora.") });
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("fora do ar");
    expect(screen.queryByRole("list", { name: "Produtos" })).not.toBeInTheDocument();
  });

  it("401 na leitura volta ao login e esconde o painel (RN-44)", async () => {
    simularApi({ [LISTA]: () => erro(401, "nao_autenticado", "Entre.") });
    abrir();
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Painel da loja" })).not.toBeInTheDocument();
  });

  it("aviso de outra aba relê a lista (RF-COM-04)", async () => {
    const chamadas = simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir();
    await screen.findByRole("listitem", { name: "Osso de couro" });
    // O aviso de outra aba chega pelo canal real (não pelo `avisarMudancaCatalogo` espionado).
    canalCatalogo().avisar("produtos");
    await waitFor(() => expect(leituras(chamadas)).toHaveLength(2));
  });
});

describe("busca, filtro e paginação (F08, RN-36)", () => {
  it("busca por nome ou categoria pelo endereço, sem escrever nada", async () => {
    const chamadas = simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir();
    await screen.findByRole("listitem", { name: "Osso de couro" });
    const campo = screen.getByRole("searchbox", { name: "Buscar por nome ou categoria" });
    expect(campo).toHaveAttribute("maxLength", "100");
    await userEvent.type(campo, "  ração ");
    await userEvent.click(screen.getByRole("button", { name: "Buscar produtos" }));
    await waitFor(() => expect(leituras(chamadas)).toHaveLength(2));
    expect(leituras(chamadas)[1]?.url.searchParams.get("busca")).toBe("ração");
    expect(leituras(chamadas)[1]?.url.searchParams.get("pagina")).toBe("1");
    expect(screen.getByTestId("endereco")).toHaveTextContent("busca=ra%C3%A7%C3%A3o");
    expect(chamadas.every((c) => c.chave.startsWith("GET "))).toBe(true);
  });

  it("filtro mantém a busca e volta à página 1", async () => {
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos(), { pagina: 2, total_paginas: 3 })),
    });
    abrir("/dogmania-painel?busca=osso&pagina=2");
    await screen.findByRole("listitem", { name: "Osso de couro" });
    expect(screen.getByRole("searchbox", { name: "Buscar por nome ou categoria" })).toHaveValue("osso");
    await userEvent.click(screen.getByRole("button", { name: /^Sem estoque/ }));
    await waitFor(() => expect(leituras(chamadas)).toHaveLength(2));
    const params = leituras(chamadas)[1]?.url.searchParams;
    expect(params?.get("disponibilidade")).toBe("sem_estoque");
    expect(params?.get("busca")).toBe("osso");
    expect(params?.get("pagina")).toBe("1");
    expect(await screen.findByRole("button", { name: /^Sem estoque/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("aba Em promoção pede promocao=true e mostra a contagem (RN-13a, ADR-007)", async () => {
    const chamadas = simularApi({
      [LISTA]: () =>
        json(200, pagina(tresProdutos(), { contagem: { todos: 3, a_venda: 2, sem_estoque: 1, promocao: 1 } })),
    });
    abrir();
    await screen.findByRole("listitem", { name: "Osso de couro" });
    await userEvent.click(screen.getByRole("button", { name: "Em promoção (1)" }));
    await waitFor(() => expect(leituras(chamadas)).toHaveLength(2));
    const params = leituras(chamadas)[1]?.url.searchParams;
    expect(params?.get("promocao")).toBe("true");
    expect(params?.get("disponibilidade")).toBe("todos");
    expect(await screen.findByRole("button", { name: "Em promoção (1)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Todos (3)" })).toHaveAttribute("aria-pressed", "false");
  });

  it("endereço inválido usa os padrões, sem erro", async () => {
    const chamadas = simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir("/dogmania-painel?disponibilidade=xyz&pagina=abc");
    await screen.findByRole("listitem", { name: "Osso de couro" });
    expect(leituras(chamadas)[0]?.url.search).toBe("?disponibilidade=todos&pagina=1");
  });

  it("paginação preserva busca e filtro", async () => {
    const chamadas = simularApi({
      [LISTA]: [
        () => json(200, pagina(tresProdutos(), { total: 30, total_paginas: 2 })),
        () => json(200, pagina(tresProdutos(), { total: 30, pagina: 2, total_paginas: 2 })),
      ],
    });
    abrir("/dogmania-painel?busca=c&disponibilidade=a_venda");
    const navegacao = await screen.findByRole("navigation", { name: "Páginas da lista" });
    expect(within(navegacao).getByText("Página 1 de 2")).toBeInTheDocument();
    expect(within(navegacao).queryByRole("link", { name: "Página anterior" })).not.toBeInTheDocument();
    await userEvent.click(within(navegacao).getByRole("link", { name: "Próxima página" }));
    expect(await screen.findByText("Página 2 de 2")).toBeInTheDocument();
    const params = leituras(chamadas)[1]?.url.searchParams;
    expect(params?.get("pagina")).toBe("2");
    expect(params?.get("busca")).toBe("c");
    expect(params?.get("disponibilidade")).toBe("a_venda");
  });

  it("página que deixou de existir oferece a última", async () => {
    simularApi({
      [LISTA]: () =>
        json(200, { ...pagina([]), pagina: 5, total: 30, total_paginas: 2, contagem: { todos: 30, a_venda: 30, sem_estoque: 0, promocao: 0 } }),
    });
    abrir("/dogmania-painel?pagina=5");
    expect(await screen.findByText("Esta página não tem mais produtos.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para a última página" })).toHaveAttribute(
      "href",
      "/dogmania-painel?pagina=2",
    );
  });
});

describe("disponibilidade (F11, RN-18 a RN-21)", () => {
  it("marca Sem estoque só depois da confirmação, avisa as abas e relê a lista", async () => {
    let liberar: (r: Response) => void = () => {};
    const depois = tresProdutos().map((p) =>
      p.id === RACAO ? { ...p, disponibilidade: "sem_estoque" as const } : p,
    );
    const chamadas = simularApi({
      [LISTA]: [() => json(200, pagina(tresProdutos())), () => json(200, pagina(depois))],
      [DISP(RACAO)]: () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    await screen.findByRole("listitem", { name: "Ração Premium 15 kg" });
    const botao = screen.getByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true });
    await userEvent.click(botao);
    // Esperando o servidor: nada muda na tela e não há duplo envio.
    expect(botao).toBeDisabled();
    expect(botao).toHaveTextContent("Salvando…");
    expect(botao).toHaveAccessibleName("Salvando… Ração Premium 15 kg");
    await userEvent.click(botao);
    expect(within(item("Ração Premium 15 kg")).getByText("À venda")).toBeInTheDocument();
    expect(aviso).not.toHaveBeenCalled();
    const envios = chamadas.filter((c) => c.chave === DISP(RACAO));
    expect(envios).toHaveLength(1);
    expect(envios[0]?.corpo).toEqual({ disponibilidade: "sem_estoque" });
    expect(envios[0]?.cabecalhos.get("X-CSRF-Token")).toBe("csrf-123");

    liberar(json(200, depois[0]));
    expect(
      await screen.findByText("Ração Premium 15 kg agora está Sem estoque e não aparece no site."),
    ).toHaveAttribute("role", "status");
    expect(aviso).toHaveBeenCalledWith("produtos");
    await waitFor(() =>
      expect(within(item("Ração Premium 15 kg")).getByText("Sem estoque")).toBeInTheDocument(),
    );
    expect(leituras(chamadas)).toHaveLength(2);
  });

  it("volta a ficar À venda (RN-20)", async () => {
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [DISP(OSSO)]: () => json(200, produto(OSSO, "Osso de couro", "a_venda")),
    });
    abrir();
    await userEvent.click(await screen.findByRole("switch", { name: "Em estoque: Osso de couro", checked: false }));
    expect(await screen.findByText("Osso de couro voltou a ficar À venda e aparece no site.")).toBeInTheDocument();
    expect(chamadas.find((c) => c.chave === DISP(OSSO))?.corpo).toEqual({ disponibilidade: "a_venda" });
  });

  it.each([
    [403, "csrf_invalido", MENSAGEM_CSRF],
    [409, "conflito", "O servidor recusou."],
    [422, "dados_invalidos", "O servidor recusou."],
    [503, "servico_indisponivel", "Não foi possível salvar agora. Nada foi alterado; tente de novo em instantes."],
  ])("recusa %i mostra a mensagem e não muda o estado", async (status, codigo, mensagem) => {
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [DISP(RACAO)]: () => erro(status, codigo, "O servidor recusou."),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(mensagem);
    expect(within(item("Ração Premium 15 kg")).getByText("À venda")).toBeInTheDocument();
    expect(aviso).not.toHaveBeenCalled();
    expect(leituras(chamadas)).toHaveLength(1);
    expect(screen.getByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true })).toBeEnabled();
  });

  it.each([502, 504])("resultado incerto (%i): relê a lista e não afirma sucesso", async (status) => {
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [DISP(RACAO)]: () => erro(status, "gateway", "x"),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    expect(await screen.findByText(MENSAGEM_INCERTO)).toBeInTheDocument();
    await waitFor(() => expect(leituras(chamadas)).toHaveLength(2));
    expect(screen.queryByText(/agora está Sem estoque/)).not.toBeInTheDocument();
    expect(aviso).not.toHaveBeenCalled();
  });

  it("rede caiu durante o envio também é incerto", async () => {
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [DISP(RACAO)]: () => {
        throw new TypeError("Failed to fetch");
      },
    });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    expect(await screen.findByText(MENSAGEM_INCERTO)).toBeInTheDocument();
    await waitFor(() => expect(leituras(chamadas)).toHaveLength(2));
  });

  it("404: o produto não existe mais e a lista é relida", async () => {
    const chamadas = simularApi({
      [LISTA]: [() => json(200, pagina(tresProdutos())), () => json(200, pagina(tresProdutos().slice(1)))],
      [DISP(RACAO)]: () => erro(404, "nao_encontrado", "Não encontrado."),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    expect(await screen.findByText(MENSAGEM_NAO_EXISTE)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("listitem", { name: "Ração Premium 15 kg" })).not.toBeInTheDocument());
    expect(leituras(chamadas)).toHaveLength(2);
  });

  it("401 na troca volta ao login", async () => {
    simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [DISP(RACAO)]: () => erro(401, "nao_autenticado", "Entre."),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeInTheDocument();
    expect(screen.queryByRole("listitem", { name: "Ração Premium 15 kg" })).not.toBeInTheDocument();
  });
});


describe("uma escrita por vez (revisão independente, bloqueante 1)", () => {
  it("troca pendente trava as escritas e a navegação da lista; ao terminar, tudo volta", async () => {
    let liberar: (r: Response) => void = () => {};
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos(), { total_paginas: 2 })),
      [DISP(RACAO)]: () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    const outra = screen.getByRole("switch", { name: "Em estoque: Osso de couro", checked: false });
    expect(outra).toBeDisabled();
    await userEvent.click(outra);
    expect(screen.getByRole("button", { name: "Excluir Osso de couro" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Buscar produtos" })).toBeDisabled();
    for (const filtro of within(screen.getByRole("group", { name: "Filtrar produtos" })).getAllByRole("button")) {
      expect(filtro).toBeDisabled();
    }
    expect(screen.queryByRole("link", { name: "Próxima página" })).not.toBeInTheDocument();
    expect(chamadas.filter((c) => c.chave.startsWith("PUT"))).toHaveLength(1);

    liberar(json(200, produto(RACAO, "Ração Premium 15 kg", "sem_estoque")));
    await screen.findByText("Ração Premium 15 kg agora está Sem estoque e não aparece no site.");
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Em estoque: Osso de couro", checked: false })).toBeEnabled(),
    );
    expect(screen.getByRole("link", { name: "Próxima página" })).toBeInTheDocument();
    expect(chamadas.filter((c) => c.chave.startsWith("PUT"))).toHaveLength(1);
  });

  it("exclusão pendente: outras trocas ficam travadas e a confirmação continua aberta", async () => {
    let liberar: (r: Response) => void = () => {};
    simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [EXCLUIR(RACAO)]: () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    await userEvent.click(screen.getByRole("button", { name: "Excluir definitivamente" }));
    const troca = screen.getByRole("switch", { name: "Em estoque: Osso de couro", checked: false });
    expect(troca).toBeDisabled();
    await userEvent.click(troca);
    expect(screen.getByRole("group", { name: "Excluir o produto Ração Premium 15 kg" })).toBeInTheDocument();
    liberar(erro(503, "servico_indisponivel", "x"));
    // O erro não se perde: vai para a mensagem da lista.
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível excluir agora. Nada foi alterado; tente de novo em instantes.",
    );
  });

  it("troca de filtro durante a escrita não esconde o resultado incerto", async () => {
    let liberar: (r: Response) => void = () => {};
    simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [DISP(RACAO)]: () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Sem estoque/ }));
    expect(screen.getByTestId("endereco")).toHaveTextContent(/^\/dogmania-painel$/);
    liberar(erro(504, "gateway", "x"));
    expect(await screen.findByText(MENSAGEM_INCERTO)).toBeInTheDocument();
  });
});

describe("releitura e anúncios (revisão independente)", () => {
  it("o total encontrado é anunciado num status estável (WCAG 4.1.3)", async () => {
    simularApi({
      [LISTA]: [() => json(200, pagina(tresProdutos())), () => json(200, pagina(tresProdutos().slice(1, 2)))],
    });
    abrir();
    expect(await screen.findByText("3 produtos encontrados.")).toHaveAttribute("role", "status");
    await userEvent.type(screen.getByRole("searchbox", { name: "Buscar por nome ou categoria" }), "osso");
    await userEvent.click(screen.getByRole("button", { name: "Buscar produtos" }));
    expect(await screen.findByText("1 produto encontrado.")).toHaveAttribute("role", "status");
  });

  it("durante a releitura mantém os dados anteriores com aria-busy", async () => {
    let liberar: (r: Response) => void = () => {};
    simularApi({
      [LISTA]: [
        () => json(200, pagina(tresProdutos())),
        () => new Promise<Response>((r) => (liberar = r)),
      ],
    });
    abrir();
    await screen.findByRole("listitem", { name: "Osso de couro" });
    await userEvent.click(screen.getByRole("button", { name: /^Sem estoque/ }));
    expect(screen.getByRole("list", { name: "Produtos" }).closest("[aria-busy]")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(item("Ração Premium 15 kg")).toBeInTheDocument();
    expect(screen.getByText("Atualizando a lista…")).toBeInTheDocument();
    expect(screen.queryByText("Carregando produtos…")).not.toBeInTheDocument();
    liberar(json(200, pagina(tresProdutos().slice(1, 2))));
    await waitFor(() =>
      expect(screen.queryByRole("listitem", { name: "Ração Premium 15 kg" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("list", { name: "Produtos" }).closest("[aria-busy]")).toHaveAttribute(
      "aria-busy",
      "false",
    );
  });

  it("trocando de filtro, os itens do filtro anterior ficam sem ações até a resposta (revisão F08–F15)", async () => {
    let liberar: (r: Response) => void = () => {};
    simularApi({
      [LISTA]: [
        () => json(200, pagina(tresProdutos())),
        () => new Promise<Response>((r) => (liberar = r)),
      ],
    });
    abrir();
    await screen.findByRole("listitem", { name: "Osso de couro" });
    await userEvent.click(screen.getByRole("button", { name: /^Sem estoque/ }));
    const racao = item("Ração Premium 15 kg");
    expect(within(racao).getByRole("switch")).toBeDisabled();
    expect(within(racao).getByRole("button", { name: "Excluir Ração Premium 15 kg" })).toBeDisabled();
    liberar(json(200, pagina(tresProdutos().slice(1, 2))));
    const osso = await waitFor(() => {
      expect(screen.queryByRole("listitem", { name: "Ração Premium 15 kg" })).not.toBeInTheDocument();
      return item("Osso de couro");
    });
    expect(within(osso).getByRole("switch")).toBeEnabled();
  });

  it("produto excluído some na hora e os outros ficam sem ações enquanto a lista é relida", async () => {
    let liberarLista: (r: Response) => void = () => {};
    simularApi({
      [LISTA]: [
        () => json(200, pagina(tresProdutos())),
        () => new Promise<Response>((r) => (liberarLista = r)),
      ],
      [EXCLUIR(RACAO)]: semCorpo,
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    await userEvent.click(screen.getByRole("button", { name: "Excluir definitivamente" }));
    await screen.findByText("Produto Ração Premium 15 kg excluído definitivamente.");
    expect(screen.queryByRole("listitem", { name: "Ração Premium 15 kg" })).not.toBeInTheDocument();
    expect(within(item("Osso de couro")).getByRole("switch")).toBeDisabled();
    liberarLista(json(200, pagina(tresProdutos().slice(1))));
    await waitFor(() => expect(within(item("Osso de couro")).getByRole("switch")).toBeEnabled());
    expect(screen.queryByRole("listitem", { name: "Ração Premium 15 kg" })).not.toBeInTheDocument();
  });

  it("respostas fora de ordem: só vale a do filtro atual", async () => {
    let liberarPrimeira: (r: Response) => void = () => {};
    simularApi({
      [LISTA]: [
        () => new Promise<Response>((r) => (liberarPrimeira = r)),
        () => json(200, pagina(tresProdutos().slice(1, 2))),
      ],
    });
    abrir();
    await screen.findByText("Carregando produtos…");
    await userEvent.click(screen.getByRole("button", { name: /^Sem estoque/ }));
    await screen.findByRole("listitem", { name: "Osso de couro" });
    liberarPrimeira(json(200, pagina(tresProdutos())));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole("list", { name: "Produtos" }).querySelectorAll("li")).toHaveLength(1);
  });

  it("gravação confirmada relê a lista uma vez só, mesmo com o aviso da própria aba", async () => {
    aviso.mockImplementationOnce((tipo) => canalCatalogo().avisar(tipo));
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [DISP(OSSO)]: () => json(200, produto(OSSO, "Osso de couro", "a_venda")),
    });
    abrir();
    await userEvent.click(await screen.findByRole("switch", { name: "Em estoque: Osso de couro", checked: false }));
    await screen.findByText("Osso de couro voltou a ficar À venda e aparece no site.");
    await new Promise((r) => setTimeout(r, 30));
    expect(leituras(chamadas)).toHaveLength(2);
  });

  it("não tira o foco de quem está digitando na busca", async () => {
    let liberar: (r: Response) => void = () => {};
    simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [DISP(RACAO)]: () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    const campo = screen.getByRole("searchbox", { name: "Buscar por nome ou categoria" });
    await userEvent.type(campo, "gato");
    liberar(json(200, produto(RACAO, "Ração Premium 15 kg", "sem_estoque")));
    await screen.findByText("Ração Premium 15 kg agora está Sem estoque e não aparece no site.");
    expect(campo).toHaveFocus();
  });

  it.each([
    ["sucesso", () => json(200, produto(RACAO, "Ração Premium 15 kg", "sem_estoque")), "Ração Premium 15 kg agora está Sem estoque e não aparece no site."],
    ["404", () => erro(404, "nao_encontrado", "x"), MENSAGEM_NAO_EXISTE],
  ])("foco vai para a mensagem (%s) quando a ação veio da lista", async (_n, resposta, texto) => {
    simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())), [DISP(RACAO)]: resposta });
    abrir();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Em estoque: Ração Premium 15 kg", checked: true }),
    );
    await waitFor(() => expect(screen.getByText(texto)).toHaveFocus());
  });

  it("Editar só aparece para id em formato UUID", async () => {
    simularApi({ [LISTA]: () => json(200, pagina([produto("../sessao", "Estranho", "a_venda")])) });
    abrir();
    await screen.findByRole("listitem", { name: "Estranho" });
    expect(screen.queryByRole("link", { name: "Editar Estranho" })).not.toBeInTheDocument();
  });
});

describe("exclusão definitiva (F12, RN-17)", () => {
  it("a confirmação identifica o produto e distingue de Sem estoque", async () => {
    simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    const dialogo = screen.getByRole("group", { name: "Excluir o produto Ração Premium 15 kg" });
    expect(dialogo).toHaveTextContent("Cães › Ração");
    expect(dialogo).toHaveTextContent("R$ 189,90");
    expect(dialogo).toHaveTextContent("À venda");
    expect(dialogo).toHaveTextContent("A exclusão é definitiva: não há lixeira nem restauração.");
    expect(dialogo).toHaveTextContent("desligue a chave “Em estoque”");
    expect(within(dialogo).getByRole("heading", { name: "Excluir o produto Ração Premium 15 kg" })).toHaveFocus();
  });

  it("cancelar (botão ou Esc) não envia nada e devolve o foco", async () => {
    const chamadas = simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir();
    const excluir = await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" });
    await userEvent.click(excluir);
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("group", { name: /^Excluir o produto/ })).not.toBeInTheDocument();
    expect(excluir).toHaveFocus();
    await userEvent.click(excluir);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: /^Excluir o produto/ })).not.toBeInTheDocument();
    expect(excluir).toHaveFocus();
    expect(chamadas.some((c) => c.chave.startsWith("DELETE"))).toBe(false);
    expect(item("Ração Premium 15 kg")).toBeInTheDocument();
  });

  it("Esc é ignorado durante o envio", async () => {
    let liberar: (r: Response) => void = () => {};
    simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [EXCLUIR(RACAO)]: () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    await userEvent.click(screen.getByRole("button", { name: "Excluir definitivamente" }));
    screen.getByRole("heading", { name: "Excluir o produto Ração Premium 15 kg" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("group", { name: "Excluir o produto Ração Premium 15 kg" })).toBeInTheDocument();
    liberar(semCorpo());
    await screen.findByText("Produto Ração Premium 15 kg excluído definitivamente.");
  });

  it("uma confirmação por vez", async () => {
    simularApi({ [LISTA]: () => json(200, pagina(tresProdutos())) });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    await userEvent.click(screen.getByRole("button", { name: "Excluir Osso de couro" }));
    expect(screen.getAllByRole("group", { name: /^Excluir o produto/ })).toHaveLength(1);
    expect(screen.getByRole("group", { name: "Excluir o produto Osso de couro" })).toBeInTheDocument();
  });

  it("confirmar exclui só depois do 204, avisa as abas, relê a lista e foca o aviso", async () => {
    let liberar: (r: Response) => void = () => {};
    const chamadas = simularApi({
      [LISTA]: [() => json(200, pagina(tresProdutos())), () => json(200, pagina(tresProdutos().slice(1)))],
      [EXCLUIR(RACAO)]: () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    const confirmar = screen.getByRole("button", { name: "Excluir definitivamente" });
    await userEvent.click(confirmar);
    expect(confirmar).toBeDisabled();
    expect(confirmar).toHaveTextContent("Excluindo…");
    await userEvent.click(confirmar);
    expect(item("Ração Premium 15 kg")).toBeInTheDocument();
    expect(aviso).not.toHaveBeenCalled();
    const envios = chamadas.filter((c) => c.chave === EXCLUIR(RACAO));
    expect(envios).toHaveLength(1);
    expect(envios[0]?.cabecalhos.get("X-CSRF-Token")).toBe("csrf-123");

    liberar(semCorpo());
    const sucesso = await screen.findByText("Produto Ração Premium 15 kg excluído definitivamente.");
    await waitFor(() => expect(sucesso).toHaveFocus());
    expect(aviso).toHaveBeenCalledWith("produtos");
    await waitFor(() =>
      expect(screen.queryByRole("listitem", { name: "Ração Premium 15 kg" })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("group", { name: /^Excluir o produto/ })).not.toBeInTheDocument();
  });

  it.each([
    [403, "csrf_invalido", MENSAGEM_CSRF],
    [409, "conflito", "Recusado pelo servidor."],
    [422, "dados_invalidos", "Recusado pelo servidor."],
    [503, "servico_indisponivel", "Não foi possível excluir agora. Nada foi alterado; tente de novo em instantes."],
  ])("recusa %i: mensagem na lista, produto mantido, nada relido", async (status, codigo, mensagem) => {
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [EXCLUIR(RACAO)]: () => erro(status, codigo, "Recusado pelo servidor."),
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    await userEvent.click(screen.getByRole("button", { name: "Excluir definitivamente" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(mensagem);
    expect(item("Ração Premium 15 kg")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir Ração Premium 15 kg" })).toBeEnabled();
    expect(leituras(chamadas)).toHaveLength(1);
    expect(aviso).not.toHaveBeenCalled();
  });

  it.each([
    ["502", () => erro(502, "gateway", "x")],
    ["504", () => erro(504, "gateway", "x")],
    ["queda de rede", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("resultado incerto (%s) fecha a confirmação, relê e não diz que excluiu", async (_n, resposta) => {
    const chamadas = simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [EXCLUIR(RACAO)]: resposta,
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    await userEvent.click(screen.getByRole("button", { name: "Excluir definitivamente" }));
    expect(await screen.findByText(MENSAGEM_INCERTO)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Excluir o produto/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/excluído definitivamente/)).not.toBeInTheDocument();
    await waitFor(() => expect(leituras(chamadas)).toHaveLength(2));
    expect(aviso).not.toHaveBeenCalled();
  });

  it("404: já excluído por outra conta", async () => {
    simularApi({
      [LISTA]: [() => json(200, pagina(tresProdutos())), () => json(200, pagina(tresProdutos().slice(1)))],
      [EXCLUIR(RACAO)]: () => erro(404, "nao_encontrado", "x"),
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    await userEvent.click(screen.getByRole("button", { name: "Excluir definitivamente" }));
    expect(await screen.findByText(MENSAGEM_NAO_EXISTE)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("listitem", { name: "Ração Premium 15 kg" })).not.toBeInTheDocument(),
    );
  });

  it("401 na exclusão volta ao login", async () => {
    simularApi({
      [LISTA]: () => json(200, pagina(tresProdutos())),
      [EXCLUIR(RACAO)]: () => erro(401, "nao_autenticado", "x"),
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Excluir Ração Premium 15 kg" }));
    await userEvent.click(screen.getByRole("button", { name: "Excluir definitivamente" }));
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeInTheDocument();
  });
});
