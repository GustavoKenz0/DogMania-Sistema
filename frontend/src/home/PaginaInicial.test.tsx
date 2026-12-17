import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { avisarMudancaCatalogo } from "../sincronizacao/canalCatalogo";
import { LOJA, erro, json, produto, simularApi } from "../testes/apiPublicaSimulada";
import type { Tratador } from "../testes/apiPublicaSimulada";
import { PaginaInicial } from "./PaginaInicial";
import { ProvedorLoja } from "../componentes/layout/ProvedorLoja";

function abrir(destaques: Tratador | Tratador[], loja: Tratador = () => json(200, LOJA)) {
  const api = simularApi({ "GET /api/destaques": destaques, "GET /api/loja": loja });
  render(
    <MemoryRouter>
      <PaginaInicial />
    </MemoryRouter>,
    { wrapper: ProvedorLoja },
  );
  return api;
}

const secaoDestaques = () => screen.getByRole("region", { name: "Novidades da loja" });

describe("página inicial (F01)", () => {
  it("mostra o título, os banners e os destaques (a logo oficial fica no cabeçalho)", async () => {
    const itens = [1, 2, 3, 4].map((n) => produto(n));
    abrir(() => json(200, itens));
    expect(screen.getByRole("heading", { level: 1, name: /Dogmania Pet Shop/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Novidades da Dogmania" })).toBeInTheDocument();

    const cartoes = await within(secaoDestaques()).findAllByRole("article");
    expect(cartoes.map((c) => within(c).getByRole("heading").textContent)).toEqual([
      "Produto 1",
      "Produto 2",
      "Produto 3",
      "Produto 4",
    ]);
    const primeiro = cartoes[0] as HTMLElement;
    expect(within(primeiro).getByRole("link")).toHaveAttribute("href", `/produto/${itens[0]?.id}`);
    // O nome já está no link; a imagem é decorativa para não repetir a leitura (S10).
    expect(primeiro.querySelector("img")).toHaveAttribute("alt", "");
    expect(primeiro).toHaveTextContent("R$ 19,90");
    expect(primeiro).toHaveTextContent("Cães");
  });

  it("nunca chama os destaques de mais vendidos (RN-30)", async () => {
    abrir(() => json(200, [produto(1)]));
    await within(secaoDestaques()).findByRole("article");
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/mais vendid/);
  });

  it("mostra o selo quando preenchido", async () => {
    abrir(() => json(200, [produto(1, { selo: "Lançamento" })]));
    expect(await within(secaoDestaques()).findByText("Lançamento")).toBeInTheDocument();
  });

  it("atalhos: catálogo, WhatsApp e mapa", async () => {
    abrir(() => json(200, []));
    const atalhos = screen.getByRole("navigation", { name: "Atalhos" });
    expect(within(atalhos).getByRole("link", { name: /Ver todos os produtos/ })).toHaveAttribute("href", "/catalogo");
    const whatsapp = await within(atalhos).findByRole("link", { name: /WhatsApp/ });
    expect(whatsapp).toHaveAttribute("href", LOJA.link_whatsapp);
    expect(whatsapp).toHaveAttribute("rel", "noopener noreferrer");
    const mapa = within(atalhos).getByRole("link", { name: /mapa/i });
    expect(mapa.getAttribute("href")).toMatch(/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
    expect(mapa).toHaveAttribute("target", "_blank");
  });

  it("0 destaques: estado vazio com convite ao catálogo, sem alerta", async () => {
    abrir(() => json(200, []));
    expect(await within(secaoDestaques()).findByText(/ainda não há novidades/i)).toBeInTheDocument();
    expect(within(secaoDestaques()).getByRole("status")).toHaveTextContent(/ainda não há novidades/i);
    expect(within(secaoDestaques()).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("1 destaque mostra só esse; 5 mostram no máximo 4", async () => {
    abrir(() => json(200, [1, 2, 3, 4, 5].map((n) => produto(n))));
    expect(await within(secaoDestaques()).findAllByRole("article")).toHaveLength(4);
  });

  it("1 destaque", async () => {
    abrir(() => json(200, [produto(7)]));
    expect(await within(secaoDestaques()).findAllByRole("article")).toHaveLength(1);
  });

  it("falha: aviso com nova tentativa e contato com a loja; não diz que não há produtos", async () => {
    abrir([() => erro(500), () => json(200, [produto(1)])]);
    const alerta = await within(secaoDestaques()).findByRole("alert");
    expect(alerta).not.toHaveTextContent(/ainda não há/i);
    expect(await within(alerta).findByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", LOJA.link_whatsapp);
    await userEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(await within(secaoDestaques()).findByRole("article")).toBeInTheDocument();
  });

  it("fora do ar (503) é diferente de falha comum", async () => {
    abrir(() => erro(503));
    expect(await within(secaoDestaques()).findByRole("alert")).toHaveTextContent(/fora do ar/i);
  });

  it("dados da loja em falha: catálogo continua; WhatsApp e mapa não aparecem quebrados", async () => {
    const api = abrir(() => json(200, []), () => erro(500));
    await waitFor(() => expect(api.contar("GET /api/loja")).toBeGreaterThan(0));
    const atalhos = screen.getByRole("navigation", { name: "Atalhos" });
    expect(within(atalhos).getByRole("link", { name: /Ver todos os produtos/ })).toBeInTheDocument();
    await waitFor(() => expect(within(atalhos).queryByRole("link", { name: /WhatsApp/ })).not.toBeInTheDocument());
    expect(within(atalhos).queryByRole("link", { name: /mapa/i })).not.toBeInTheDocument();
  });

  it("link de WhatsApp adulterado é trocado pelo montado com os dígitos", async () => {
    abrir(() => json(200, []), () => json(200, { ...LOJA, link_whatsapp: "javascript:alert(1)" }));
    const atalhos = screen.getByRole("navigation", { name: "Atalhos" });
    expect(await within(atalhos).findByRole("link", { name: /WhatsApp/ })).toHaveAttribute(
      "href",
      "https://wa.me/5544999990000",
    );
  });

  it("aviso de mudança de produtos recarrega os destaques (RF-COM-04)", async () => {
    const api = abrir([() => json(200, [produto(1)]), () => json(200, [produto(2), produto(1)])]);
    await within(secaoDestaques()).findByRole("article");
    act(() => avisarMudancaCatalogo("produtos"));
    // S7: enquanto relê, os destaques atuais continuam na tela (sem voltar a "carregando").
    expect(within(secaoDestaques()).getAllByRole("article")).toHaveLength(1);
    await waitFor(() => expect(within(secaoDestaques()).getAllByRole("article")).toHaveLength(2));
    expect(api.contar("GET /api/destaques")).toBe(2);
  });

  it("falha ao reler os destaques mantém os atuais com aviso de que podem estar desatualizados", async () => {
    abrir([() => json(200, [produto(1)]), () => erro(500), () => json(200, [produto(2), produto(1)])]);
    await within(secaoDestaques()).findByRole("article");
    act(() => avisarMudancaCatalogo("produtos"));
    const alerta = await within(secaoDestaques()).findByRole("alert");
    expect(alerta).toHaveTextContent(/podem estar desatualizados/);
    expect(within(secaoDestaques()).getAllByRole("article")).toHaveLength(1);
    await userEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(within(secaoDestaques()).getAllByRole("article")).toHaveLength(2));
    expect(within(secaoDestaques()).queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("faixa de promoções (RN-13a, ADR-007)", () => {
  function abrirComPromocoes(promocoes: Tratador | Tratador[]) {
    const api = simularApi({
      "GET /api/destaques": () => json(200, [produto(1)]),
      "GET /api/loja": () => json(200, LOJA),
      "GET /api/produtos": promocoes,
    });
    render(
      <MemoryRouter>
        <PaginaInicial />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    return api;
  }

  it("mostra até 4 produtos em promoção com link para o catálogo filtrado", async () => {
    const itens = [1, 2, 3, 4].map((n) => produto(n + 10, { selo: "Promoção" }));
    const api = abrirComPromocoes(() =>
      json(200, { itens, total: 4, pagina: 1, tamanho: 4, total_paginas: 1 }),
    );
    const faixa = await screen.findByRole("region", { name: "Promoções" });
    expect(within(faixa).getAllByRole("listitem")).toHaveLength(4);
    expect(within(faixa).getByRole("link", { name: /Ver todas as promoções/ })).toHaveAttribute(
      "href",
      "/catalogo?promocao=1",
    );
    expect(api.chamadas.some((c) => c.startsWith("GET /api/produtos?promocao=true&tamanho=4"))).toBe(true);
  });

  it("falha ao reler as promoções tira a faixa (não mostra promoção sem confirmar)", async () => {
    const itens = [produto(11, { selo: "Promoção" })];
    abrirComPromocoes([
      () => json(200, { itens, total: 1, pagina: 1, tamanho: 4, total_paginas: 1 }),
      () => erro(503),
    ]);
    await screen.findByRole("region", { name: "Promoções" });
    act(() => avisarMudancaCatalogo("produtos"));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Promoções" })).not.toBeInTheDocument());
  });

  it("sem promoções ou com falha, a faixa não aparece e a home continua", async () => {
    abrirComPromocoes(() => erro(503));
    await within(secaoDestaques()).findByRole("listitem");
    expect(screen.queryByRole("region", { name: "Promoções" })).not.toBeInTheDocument();
  });
});

describe("atalhos de categoria desatualizados (ADR-006 §2.8)", () => {
  const AVISO = "Não foi possível atualizar as categorias. Os atalhos podem estar desatualizados.";
  const CATEGORIAS_ROTINA = [
    { id: "c-racoes", nome: "Rações", subcategorias: [] },
    { id: "c-brinquedos", nome: "Brinquedos", subcategorias: [] },
  ];
  const secaoRotinas = () => screen.getByRole("region", { name: "Um cuidado para cada rotina." });

  function abrirComCategorias(categorias: Tratador | Tratador[]) {
    const api = simularApi({
      "GET /api/destaques": () => json(200, [produto(1)]),
      "GET /api/loja": () => json(200, LOJA),
      "GET /api/categorias": categorias,
    });
    render(
      <MemoryRouter>
        <PaginaInicial />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    return api;
  }

  it("carga inicial sem dados não mostra atalhos nem aviso", async () => {
    abrirComCategorias(() => erro(503));
    await within(secaoDestaques()).findByRole("article");
    expect(screen.queryByRole("region", { name: "Um cuidado para cada rotina." })).not.toBeInTheDocument();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
  });

  it("enquanto relê, mantém os atalhos sem aviso", async () => {
    abrirComCategorias([() => json(200, CATEGORIAS_ROTINA), () => new Promise<Response>(() => {})]);
    await screen.findByRole("region", { name: "Um cuidado para cada rotina." });
    expect(within(secaoRotinas()).getByRole("link", { name: /Rações/ })).toBeInTheDocument();
    act(() => avisarMudancaCatalogo("categorias"));
    expect(within(secaoRotinas()).getByRole("link", { name: /Brinquedos/ })).toBeInTheDocument();
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument();
  });

  it("falha com dados anteriores avisa; os atalhos continuam; nova tentativa com sucesso limpa", async () => {
    const api = abrirComCategorias([
      () => json(200, CATEGORIAS_ROTINA),
      () => erro(500),
      () => json(200, CATEGORIAS_ROTINA),
    ]);
    await screen.findByRole("region", { name: "Um cuidado para cada rotina." });
    act(() => avisarMudancaCatalogo("categorias"));
    const texto = await within(secaoRotinas()).findByText(AVISO);
    expect(texto.closest("[role=status]")).not.toBeNull();
    expect(within(secaoRotinas()).getByRole("link", { name: /Rações/ })).toHaveAttribute(
      "href",
      "/catalogo?categoria=c-racoes",
    );
    await userEvent.click(within(secaoRotinas()).getByRole("button", { name: "Tentar atualizar as categorias de novo" }));
    await waitFor(() => expect(screen.queryByText(AVISO)).not.toBeInTheDocument());
    expect(api.contar("GET /api/categorias")).toBe(3);
    expect(within(secaoRotinas()).getByRole("link", { name: /Rações/ })).toBeInTheDocument();
  });
});
