import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { avisarMudancaCatalogo } from "../sincronizacao/canalCatalogo";
import { INTERVALO_ATUALIZACAO_CATALOGO_MS } from "./parametros";
import {
  AREIA_GATOS,
  CAES,
  CATEGORIAS,
  GATOS,
  LOJA,
  RACAO_CAES,
  erro,
  json,
  produto,
  simularApi,
} from "../testes/apiPublicaSimulada";
import type { Tratador } from "../testes/apiPublicaSimulada";
import { PaginaCatalogo } from "./PaginaCatalogo";
import { ProvedorLoja } from "../componentes/layout/ProvedorLoja";

function pagina(itens: unknown[], total = itens.length, numero = 1) {
  return { itens, total, pagina: numero, tamanho: 12, total_paginas: Math.ceil(total / 12) };
}

function Endereco() {
  const local = useLocation();
  return <output data-testid="endereco">{`${local.pathname}${local.search}`}</output>;
}

function abrir(caminho = "/catalogo") {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/catalogo" element={<PaginaCatalogo />} />
      </Routes>
      <Endereco />
    </MemoryRouter>,
    { wrapper: ProvedorLoja },
  );
}

function api(
  produtos: Tratador | Tratador[],
  categorias: Tratador | Tratador[] = () => json(200, CATEGORIAS),
) {
  return simularApi({
    "GET /api/produtos": produtos,
    "GET /api/categorias": categorias,
    "GET /api/loja": () => json(200, LOJA),
  });
}

const endereco = () => screen.getByTestId("endereco").textContent ?? "";
const pedidosDeProdutos = (chamadas: string[]) => chamadas.filter((c) => c.startsWith("GET /api/produtos"));

describe("catálogo público (F04)", () => {
  it("lista os produtos em cartões e informa a quantidade", async () => {
    api(() => json(200, pagina([produto(1), produto(2)])));
    abrir();
    expect(await screen.findByText("2 produtos encontrados")).toBeInTheDocument();
    const lista = screen.getByRole("list", { name: "Produtos" });
    expect(within(lista).getAllByRole("article")).toHaveLength(2);
    expect(screen.getByRole("heading", { level: 1, name: "Catálogo" })).toBeInTheDocument();
  });

  it("um único resultado usa o singular", async () => {
    api(() => json(200, pagina([produto(1)])));
    abrir();
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
  });

  it("envia busca, categoria, subcategoria e página do endereço para a API", async () => {
    const simulada = api(() => json(200, pagina([produto(1)], 13, 2)));
    abrir(`/catalogo?busca=racao&categoria=${CAES}&subcategoria=${RACAO_CAES}&pagina=2`);
    await screen.findByText("13 produtos encontrados");
    const pedido = new URL((pedidosDeProdutos(simulada.chamadas).at(-1) ?? "").slice(4), "http://x");
    expect(pedido.searchParams.get("busca")).toBe("racao");
    expect(pedido.searchParams.get("categoria")).toBe(CAES);
    expect(pedido.searchParams.get("subcategoria")).toBe(RACAO_CAES);
    expect(pedido.searchParams.get("pagina")).toBe("2");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("racao");
  });

  it("paginação preserva os filtros no endereço (RN-48)", async () => {
    api(() => json(200, pagina([produto(1)], 30, 2)));
    abrir(`/catalogo?busca=racao&categoria=${CAES}&pagina=2`);
    const navegacao = await screen.findByRole("navigation", { name: "Paginação" });
    expect(within(navegacao).getByText("Página 2 de 3")).toBeInTheDocument();
    expect(within(navegacao).getByRole("link", { name: "Próxima página" })).toHaveAttribute(
      "href",
      `/catalogo?busca=racao&categoria=${CAES}&pagina=3`,
    );
    expect(within(navegacao).getByRole("link", { name: "Página anterior" })).toHaveAttribute(
      "href",
      `/catalogo?busca=racao&categoria=${CAES}`,
    );
  });

  it("uma página só não mostra paginação", async () => {
    api(() => json(200, pagina([produto(1)])));
    abrir();
    await screen.findByText("1 produto encontrado");
    expect(screen.queryByRole("navigation", { name: "Paginação" })).not.toBeInTheDocument();
  });

  it.each(["pagina=abc", "pagina=0", "pagina=-1", "categoria=xyz&pagina=2.5"])(
    "endereço inválido (%s) volta ao padrão sem erro",
    async (consulta) => {
      const simulada = api(() => json(200, pagina([produto(1)])));
      abrir(`/catalogo?${consulta}`);
      await screen.findByText("1 produto encontrado");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      const pedido = pedidosDeProdutos(simulada.chamadas).at(-1);
      expect(pedido).toBe("GET /api/produtos?pagina=1");
      await waitFor(() => expect(endereco()).toBe("/catalogo"));
    },
  );

  it("página além do fim volta para a primeira", async () => {
    api([() => json(200, { ...pagina([], 3, 9), total_paginas: 1 }), () => json(200, pagina([produto(1)], 3))]);
    abrir("/catalogo?busca=x&pagina=9");
    await waitFor(() => expect(endereco()).toBe("/catalogo?busca=x"));
    expect(await screen.findByText("3 produtos encontrados")).toBeInTheDocument();
  });

  it("sem resultados explica e sugere ajustar os filtros (RN-27)", async () => {
    api(() => json(200, pagina([])));
    abrir("/catalogo?busca=inexistente");
    expect(await screen.findByText("Nenhum produto encontrado")).toBeInTheDocument();
    expect(screen.getByText(/ajust/i)).toBeInTheDocument();
  });

  it("falha não é lista vazia: informa, permite tentar de novo e oferece o WhatsApp", async () => {
    api([() => erro(500), () => json(200, pagina([produto(1)]))]);
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/disponibilidade/);
    expect(screen.queryByText("Nenhum produto encontrado")).not.toBeInTheDocument();
    expect(await within(alerta).findByRole("link", { name: /WhatsApp/ })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/5544999990000"),
    );
    await userEvent.setup().click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
  });

  it("serviço fora do ar também fala de disponibilidade, com nova tentativa e WhatsApp", async () => {
    api(() => erro(503));
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível confirmar a disponibilidade dos produtos agora.");
    expect(alerta).not.toHaveTextContent(/fora do ar/);
    expect(within(alerta).getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(await within(alerta).findByRole("link", { name: /WhatsApp/ })).toBeInTheDocument();
  });

  it("página além do fim sem nenhum resultado também volta para a primeira", async () => {
    api(() => json(200, { ...pagina([]), pagina: 3, total_paginas: 0 }));
    abrir("/catalogo?busca=x&pagina=3");
    await waitFor(() => expect(endereco()).toBe("/catalogo?busca=x"));
    expect(await screen.findByText("Nenhum produto encontrado")).toBeInTheDocument();
  });
});

describe("ordenação (RN-48)", () => {
  it("começa pelos mais recentes e a escolha vai para o endereço e para a API", async () => {
    const simulada = api(() => json(200, pagina([produto(1)], 20, 2)));
    abrir(`/catalogo?busca=racao&categoria=${CAES}&pagina=2`);
    const ordem = await screen.findByRole("combobox", { name: "Ordenar por" });
    expect(ordem).toHaveValue("recentes");
    expect(within(ordem).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Mais recentes",
      "Menor preço",
      "Maior preço",
      "Nome (A–Z)",
    ]);
    await userEvent.setup().selectOptions(ordem, "menor_preco");
    await waitFor(() =>
      expect(endereco()).toBe(`/catalogo?busca=racao&categoria=${CAES}&ordem=menor_preco`),
    );
    await waitFor(() =>
      expect(pedidosDeProdutos(simulada.chamadas).at(-1)).toBe(
        `GET /api/produtos?busca=racao&categoria=${CAES}&ordem=menor_preco&pagina=1`,
      ),
    );
  });

  it("paginação e filtros preservam a ordem", async () => {
    api(() => json(200, pagina([produto(1)], 30, 1)));
    abrir("/catalogo?ordem=maior_preco");
    const navegacao = await screen.findByRole("navigation", { name: "Paginação" });
    expect(within(navegacao).getByRole("link", { name: "Próxima página" })).toHaveAttribute(
      "href",
      "/catalogo?ordem=maior_preco&pagina=2",
    );
    await userEvent.setup().selectOptions(await screen.findByRole("combobox", { name: "Categoria" }), GATOS);
    await waitFor(() => expect(endereco()).toBe(`/catalogo?categoria=${GATOS}&ordem=maior_preco`));
  });

  it("ordem inválida no endereço volta ao padrão sem erro", async () => {
    const simulada = api(() => json(200, pagina([produto(1)])));
    abrir("/catalogo?ordem=xyz");
    await screen.findByText("1 produto encontrado");
    await waitFor(() => expect(endereco()).toBe("/catalogo"));
    expect(pedidosDeProdutos(simulada.chamadas).at(-1)).toBe("GET /api/produtos?pagina=1");
    expect(screen.getByRole("combobox", { name: "Ordenar por" })).toHaveValue("recentes");
  });
});

describe("filtros do catálogo (RN-24 a RN-26)", () => {
  it("buscar preserva a categoria e volta para a primeira página", async () => {
    api(() => json(200, pagina([produto(1)], 20, 2)));
    abrir(`/catalogo?categoria=${CAES}&pagina=2`);
    const usuario = userEvent.setup();
    const campo = await screen.findByRole("searchbox", { name: "Buscar no catálogo" });
    await usuario.type(campo, "ração{Enter}");
    await waitFor(() =>
      expect(endereco()).toBe(`/catalogo?busca=ra%C3%A7%C3%A3o&categoria=${CAES}`),
    );
  });

  it("trocar a categoria preserva a busca e limpa a subcategoria; Todos remove a categoria", async () => {
    api(() => json(200, pagina([produto(1)])));
    abrir(`/catalogo?busca=racao&categoria=${CAES}&subcategoria=${RACAO_CAES}`);
    const usuario = userEvent.setup();
    const categoria = await screen.findByRole("combobox", { name: "Categoria" });
    await waitFor(() => expect(categoria).toHaveValue(CAES));
    expect(screen.getByRole("combobox", { name: "Subcategoria" })).toHaveValue(RACAO_CAES);
    await usuario.selectOptions(categoria, GATOS);
    await waitFor(() => expect(endereco()).toBe(`/catalogo?busca=racao&categoria=${GATOS}`));
    await usuario.selectOptions(screen.getByRole("combobox", { name: "Subcategoria" }), AREIA_GATOS);
    await waitFor(() =>
      expect(endereco()).toBe(`/catalogo?busca=racao&categoria=${GATOS}&subcategoria=${AREIA_GATOS}`),
    );
    await usuario.selectOptions(screen.getByRole("combobox", { name: "Categoria" }), "");
    await waitFor(() => expect(endereco()).toBe("/catalogo?busca=racao"));
    expect(screen.queryByRole("combobox", { name: "Subcategoria" })).not.toBeInTheDocument();
  });

  it("subcategoria que não é da categoria é descartada do endereço", async () => {
    const simulada = api(() => json(200, pagina([produto(1)])));
    abrir(`/catalogo?categoria=${CAES}&subcategoria=${AREIA_GATOS}`);
    await waitFor(() => expect(endereco()).toBe(`/catalogo?categoria=${CAES}`));
    await waitFor(() =>
      expect(pedidosDeProdutos(simulada.chamadas).at(-1)).toBe(
        `GET /api/produtos?categoria=${CAES}&pagina=1`,
      ),
    );
  });

  it("sem a lista de categorias, o catálogo continua funcionando", async () => {
    api(() => json(200, pagina([produto(1)])), () => erro(500));
    abrir(`/catalogo?categoria=${CAES}`);
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Categoria" })).not.toBeInTheDocument();
    expect(endereco()).toBe(`/catalogo?categoria=${CAES}`);
  });
});

describe("aviso de mudança de outra aba (RF-COM-04, S7)", () => {
  it("aviso de produtos relê a lista mantendo a atual na tela e os parâmetros", async () => {
    const simulada = api([
      () => json(200, pagina([produto(1)])),
      () => json(200, pagina([produto(1), produto(2)])),
    ]);
    abrir(`/catalogo?categoria=${CAES}`);
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    act(() => avisarMudancaCatalogo("produtos"));
    expect(screen.queryByText("Carregando produtos…")).not.toBeInTheDocument();
    expect(screen.getByText("1 produto encontrado")).toBeInTheDocument();
    expect(await screen.findByText("2 produtos encontrados")).toBeInTheDocument();
    const pedidos = pedidosDeProdutos(simulada.chamadas);
    expect(pedidos).toHaveLength(2);
    expect(pedidos[1]).toBe(pedidos[0]);
    expect(endereco()).toBe(`/catalogo?categoria=${CAES}`);
  });

  it("falha ao reler avisa que a lista pode estar desatualizada; nova tentativa traz os dados novos", async () => {
    api([
      () => json(200, pagina([produto(1)])),
      () => erro(503),
      () => json(200, pagina([produto(1), produto(2)])),
    ]);
    abrir();
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    act(() => avisarMudancaCatalogo("produtos"));
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(
      "Não foi possível confirmar a disponibilidade dos produtos agora. A lista abaixo pode estar desatualizada.",
    );
    expect(within(alerta).getByRole("link", { name: /WhatsApp/ })).toBeInTheDocument();
    expect(screen.getByText("1 produto encontrado")).toBeInTheDocument();

    await userEvent.setup().click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(screen.queryByText("Carregando produtos…")).not.toBeInTheDocument();
    expect(await screen.findByText("2 produtos encontrados")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("aviso de categorias não relê os produtos", async () => {
    const simulada = api(() => json(200, pagina([produto(1)])));
    abrir();
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    act(() => avisarMudancaCatalogo("categorias"));
    await waitFor(() => expect(simulada.contar("GET /api/categorias")).toBe(2));
    expect(pedidosDeProdutos(simulada.chamadas)).toHaveLength(1);
  });
});

describe("categorias desatualizadas nos filtros (ADR-006 §2.8)", () => {
  const AVISO = "Não foi possível atualizar as categorias. As opções podem estar desatualizadas.";
  const seletorCategoria = () => screen.getByRole("combobox", { name: "Categoria" });

  async function abrirComCategorias(categorias: Tratador[]) {
    const simulada = api(() => json(200, pagina([produto(1)])), categorias);
    abrir();
    expect(await screen.findByRole("option", { name: "Cães" })).toBeInTheDocument();
    return simulada;
  }

  it("carga inicial sem dados não mostra o aviso de desatualizado", async () => {
    api(() => json(200, pagina([produto(1)])), () => erro(503));
    abrir();
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
  });

  it("enquanto relê, mantém as categorias e não mostra aviso", async () => {
    let liberar: (resposta: Response) => void = () => undefined;
    await abrirComCategorias([
      () => json(200, CATEGORIAS),
      () => new Promise<Response>((resolver) => (liberar = resolver)),
    ]);
    act(() => avisarMudancaCatalogo("categorias"));
    expect(seletorCategoria()).toBeEnabled();
    expect(screen.getByRole("option", { name: "Cães" })).toBeInTheDocument();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
    liberar(json(200, CATEGORIAS));
  });

  it("falha com dados anteriores avisa sem travar os filtros", async () => {
    await abrirComCategorias([() => json(200, CATEGORIAS), () => erro(503)]);
    act(() => avisarMudancaCatalogo("categorias"));
    expect(await screen.findByText(AVISO)).toBeInTheDocument();
    expect(screen.getByText(AVISO).closest("[role=status]")).not.toBeNull();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.setup().selectOptions(seletorCategoria(), "Gatos");
    await waitFor(() => expect(endereco()).toBe(`/catalogo?categoria=${GATOS}`));
  });

  it("nova tentativa com sucesso limpa o aviso; falha repetida não recria o aviso", async () => {
    const simulada = await abrirComCategorias([
      () => json(200, CATEGORIAS),
      () => erro(500),
      () => erro(500),
      () => json(200, CATEGORIAS),
    ]);
    act(() => avisarMudancaCatalogo("categorias"));
    const texto = await screen.findByText(AVISO);
    const usuario = userEvent.setup();
    const tentar = screen.getByRole("button", { name: "Tentar atualizar as categorias de novo" });

    await usuario.click(tentar);
    await waitFor(() => expect(simulada.contar("GET /api/categorias")).toBe(3));
    // Mesma falha: o mesmo elemento continua (não é anunciado de novo).
    await waitFor(() => expect(tentar).not.toHaveAttribute("aria-disabled"));
    expect(screen.getByText(AVISO)).toBe(texto);

    await usuario.click(tentar);
    await waitFor(() => expect(screen.queryByText(AVISO)).not.toBeInTheDocument());
    expect(simulada.contar("GET /api/categorias")).toBe(4);
    expect(seletorCategoria()).toBeEnabled();
  });
});

describe("atualização periódica do catálogo aberto (RF-COM-04)", () => {
  const passar = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  /** Os efeitos que agendam o relógio rodam depois da pintura: espera por eles antes de avançar o tempo. */
  const assentar = () => act(async () => {});
  const parametrosDe = (chamada: string | undefined) =>
    new URL((chamada ?? "").slice(4), "http://x").searchParams.toString();

  function definirAbaOculta(oculta: boolean) {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => oculta });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (document as { hidden?: boolean }).hidden;
  });

  it("produtos mudados aparecem sozinhos após o intervalo, com os mesmos filtros, ordem, página e endereço", async () => {
    const simulada = api([
      () => json(200, pagina([produto(13)], 13, 2)),
      () => json(200, pagina([produto(13), produto(14)], 14, 2)),
    ]);
    abrir(`/catalogo?busca=racao&categoria=${CAES}&ordem=menor_preco&pagina=2`);
    expect(await screen.findByText("13 produtos encontrados")).toBeInTheDocument();
    await assentar();
    const enderecoAntes = endereco();
    const primeiro = pedidosDeProdutos(simulada.chamadas).at(-1);

    passar(INTERVALO_ATUALIZACAO_CATALOGO_MS - 1_000);
    expect(pedidosDeProdutos(simulada.chamadas)).toHaveLength(1);

    passar(1_000);
    // Durante a releitura a lista continua na tela (sem voltar a "carregando").
    expect(screen.queryByText("Carregando produtos…")).not.toBeInTheDocument();
    expect(screen.getByText("13 produtos encontrados")).toBeInTheDocument();

    expect(await screen.findByText("14 produtos encontrados")).toBeInTheDocument();
    const pedidos = pedidosDeProdutos(simulada.chamadas);
    expect(pedidos).toHaveLength(2);
    expect(parametrosDe(pedidos[1])).toBe(parametrosDe(primeiro));
    expect(endereco()).toBe(enderecoAntes);
    expect(within(screen.getByRole("navigation", { name: "Paginação" })).getByText("Página 2 de 2")).toBeInTheDocument();
  });

  it("falha ao atualizar mantém a lista com aviso de disponibilidade não confirmada, nunca lista vazia", async () => {
    api([() => json(200, pagina([produto(1)])), () => erro(500)]);
    abrir();
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    await assentar();

    passar(INTERVALO_ATUALIZACAO_CATALOGO_MS);
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(/disponibilidade/);
    expect(alerta).toHaveTextContent(/pode estar desatualizada/);
    expect(screen.queryByText("Nenhum produto encontrado")).not.toBeInTheDocument();
    expect(screen.getByText("1 produto encontrado")).toBeInTheDocument();
  });

  it("aba oculta não consulta; ao voltar, relê uma vez", async () => {
    const simulada = api(() => json(200, pagina([produto(1)])));
    abrir();
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    await assentar();

    definirAbaOculta(true);
    passar(INTERVALO_ATUALIZACAO_CATALOGO_MS * 5);
    expect(pedidosDeProdutos(simulada.chamadas)).toHaveLength(1);

    definirAbaOculta(false);
    passar(0);
    await waitFor(() => expect(pedidosDeProdutos(simulada.chamadas)).toHaveLength(2));
    expect(screen.getByText("1 produto encontrado")).toBeInTheDocument();
  });

  it("sair da página encerra a atualização", async () => {
    const simulada = api(() => json(200, pagina([produto(1)])));
    const { unmount } = abrir();
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    await assentar();
    unmount();
    passar(INTERVALO_ATUALIZACAO_CATALOGO_MS * 3);
    expect(pedidosDeProdutos(simulada.chamadas)).toHaveLength(1);
  });
});
