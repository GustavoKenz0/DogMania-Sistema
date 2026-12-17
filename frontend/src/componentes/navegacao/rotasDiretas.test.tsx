import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Rotas } from "../../App";
import { CAES, CATEGORIAS, LOJA, RACAO_CAES, json, produto, simularApi } from "../../testes/apiPublicaSimulada";

/** RF-NAV-01 / F17: abrir ou recarregar um endereço direto equivale a montar o app nele. */
function abrirDireto() {
  return simularApi({
    "GET /api/categorias": () => json(200, CATEGORIAS),
    "GET /api/loja": () => json(200, LOJA),
    "GET /api/destaques": () => json(200, [produto(1)]),
    "GET /api/produtos": () => json(200, { itens: [produto(1)], total: 1, pagina: 1, tamanho: 12, total_paginas: 1 }),
  });
}

function montar(caminho: string) {
  const api = abrirDireto();
  render(
    <MemoryRouter initialEntries={[caminho]}>
      <Rotas />
    </MemoryRouter>,
  );
  return api;
}

describe("rotas diretas (F02, F17)", () => {
  it("a home abre direto com o cabeçalho e os destaques", async () => {
    montar("/");
    expect(screen.getByRole("heading", { level: 1, name: /Dogmania Pet Shop/ })).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();
    const destaques = screen.getByRole("region", { name: "Novidades da loja" });
    expect(await within(destaques).findByRole("article")).toHaveTextContent("Produto 1");
  });

  it("link direto do catálogo preserva os filtros válidos no cabeçalho", async () => {
    montar(`/catalogo?busca=ra%C3%A7%C3%A3o&categoria=${CAES}&subcategoria=${RACAO_CAES}`);
    const nav = screen.getByRole("navigation", { name: "Categorias" });
    expect(await within(nav).findByRole("link", { name: "Cães" })).toHaveAttribute("aria-current", "page");
    expect(within(screen.getByRole("banner")).getByRole("searchbox", { name: "Buscar produtos" })).toHaveValue("ração");
  });

  it("endereço desconhecido mostra página não encontrada com o cabeçalho", async () => {
    montar("/qualquer/coisa");
    expect(screen.getByRole("heading", { name: "Página não encontrada" })).toBeInTheDocument();
    expect(await within(screen.getByRole("navigation", { name: "Categorias" })).findByRole("link", { name: "Cães" })).toBeInTheDocument();
  });
});

describe("dados da loja: uma solicitação por página pública (RN-35)", () => {
  it("home: cabeçalho, página e rodapé dividem um único GET /api/loja", async () => {
    const api = montar("/");
    const rodape = screen.getByRole("contentinfo");
    expect(await within(rodape).findByRole("link", { name: /Av\. Exemplo/ })).toBeInTheDocument();
    expect(await screen.findAllByRole("link", { name: /WhatsApp/ })).not.toHaveLength(0);
    expect(api.contar("GET /api/loja")).toBe(1);
  });

  it("navegar entre rotas públicas reaproveita os dados, sem nova solicitação", async () => {
    const api = montar("/");
    const rodape = screen.getByRole("contentinfo");
    await within(rodape).findByRole("link", { name: /Av\. Exemplo/ });
    await userEvent.click(screen.getByRole("link", { name: /Ver todos os produtos/ }));
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    expect(within(rodape).getByRole("link", { name: /Av\. Exemplo/ })).toBeInTheDocument();
    expect(api.contar("GET /api/loja")).toBe(1);
  });

  it("catálogo aberto direto também faz uma solicitação só", async () => {
    const api = montar("/catalogo");
    expect(await screen.findByText("1 produto encontrado")).toBeInTheDocument();
    await within(screen.getByRole("contentinfo")).findByRole("link", { name: /Av\. Exemplo/ });
    expect(api.contar("GET /api/loja")).toBe(1);
  });
});
