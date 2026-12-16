import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Rotas } from "../../App";
import { CAES, CATEGORIAS, LOJA, RACAO_CAES, json, produto, simularApi } from "../../testes/apiPublicaSimulada";

/** RF-NAV-01 / F17: abrir ou recarregar um endereço direto equivale a montar o app nele. */
function abrirDireto(caminho: string) {
  simularApi({
    "GET /api/categorias": () => json(200, CATEGORIAS),
    "GET /api/loja": () => json(200, LOJA),
    "GET /api/destaques": () => json(200, [produto(1)]),
  });
  render(
    <MemoryRouter initialEntries={[caminho]}>
      <Rotas />
    </MemoryRouter>,
  );
}

describe("rotas diretas (F02, F17)", () => {
  it("a home abre direto com o cabeçalho e os destaques", async () => {
    abrirDireto("/");
    expect(screen.getByRole("heading", { level: 1, name: /Dogmania Pet Shop/ })).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(await screen.findByRole("article")).toHaveTextContent("Produto 1");
  });

  it("link direto do catálogo preserva os filtros válidos no cabeçalho", async () => {
    abrirDireto(`/catalogo?busca=ra%C3%A7%C3%A3o&categoria=${CAES}&subcategoria=${RACAO_CAES}`);
    const nav = screen.getByRole("navigation", { name: "Categorias" });
    expect(await within(nav).findByRole("link", { name: "Cães" })).toHaveAttribute("aria-current", "page");
    expect(within(screen.getByRole("banner")).getByRole("searchbox", { name: "Buscar produtos" })).toHaveValue("ração");
  });

  it("endereço desconhecido mostra página não encontrada com o cabeçalho", async () => {
    abrirDireto("/qualquer/coisa");
    expect(screen.getByRole("heading", { name: "Página não encontrada" })).toBeInTheDocument();
    expect(await within(screen.getByRole("navigation", { name: "Categorias" })).findByRole("link", { name: "Cães" })).toBeInTheDocument();
  });
});
