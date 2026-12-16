import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { CATEGORIAS, LOJA, json, simularApi } from "../../testes/apiPublicaSimulada";
import { Layout } from "./Layout";

describe("Layout base", () => {
  it("tem atalho para o conteúdo e as regiões principais", () => {
    simularApi({
      "GET /api/categorias": () => json(200, CATEGORIAS),
      "GET /api/loja": () => json(200, LOJA),
    });
    render(
      <MemoryRouter>
        <Layout>
          <h1>Conteúdo</h1>
        </Layout>
      </MemoryRouter>,
    );
    const atalho = screen.getByRole("link", { name: "Pular para o conteúdo" });
    expect(atalho).toHaveAttribute("href", "#conteudo");
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "conteudo");
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Dogmania/ })).toHaveAttribute("href", "/");
  });
});
