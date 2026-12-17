import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rotas } from "../App";
import { CATEGORIAS, LOJA, erro, json, simularApi } from "../testes/apiPublicaSimulada";

const ROTA = "/politica-de-privacidade";
const titulo = () => screen.getByRole("heading", { level: 1, name: "Política de privacidade" });

function abrir(caminho: string, loja: () => Response = () => json(200, LOJA)) {
  simularApi({
    "GET /api/categorias": () => json(200, CATEGORIAS),
    "GET /api/loja": loja,
  });
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Rotas />
    </MemoryRouter>,
  );
}

describe("página de política de privacidade (RNF-17, RNF-18)", () => {
  const rolar = vi.fn();

  beforeEach(() => {
    rolar.mockClear();
    vi.stubGlobal("scrollTo", rolar);
    document.title = "Dogmania Pet Shop — Maringá";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("abre pelo endereço direto, sem tirar o foco do início da página", async () => {
    abrir(ROTA);
    expect(titulo()).toBeInTheDocument();
    expect(document.title).toBe("Política de privacidade — Dogmania Pet Shop");
    expect(document.body).toHaveFocus();
    expect(rolar).not.toHaveBeenCalled();
    expect(await screen.findByText(/CEP 87000-000/)).toBeInTheDocument();
  });

  it("abre pelo link do rodapé, volta ao topo e leva o foco ao título", async () => {
    abrir("/endereco-desconhecido");
    const rodape = screen.getByRole("contentinfo");
    await userEvent.setup().click(within(rodape).getByRole("link", { name: "Política de privacidade" }));
    expect(titulo()).toHaveFocus();
    expect(rolar).toHaveBeenCalledWith(0, 0);
    expect(within(rodape).getByRole("link", { name: "Política de privacidade" })).toHaveAttribute("aria-current", "page");
  });

  it("devolve o título anterior da aba ao sair", () => {
    const { unmount } = abrir(ROTA);
    unmount();
    expect(document.title).toBe("Dogmania Pet Shop — Maringá");
  });

  it("não depende dos dados da loja para mostrar o texto", async () => {
    abrir(ROTA, () => erro(503));
    expect(await screen.findByText(/Não foi possível carregar os contatos da loja/)).toBeInTheDocument();
    expect(titulo()).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Cookies e armazenamento no navegador" })).toBeInTheDocument();
  });

  it("avisa que é preliminar e lista o que a loja ainda precisa definir", () => {
    abrir(ROTA);
    expect(screen.getByRole("note")).toHaveTextContent(/Versão preliminar/);
    const pendencias = screen.getByRole("region", { name: "O que a loja ainda precisa definir" });
    for (const tema of [/CNPJ/, /canal/i, /pode consultar/i, /base legal/i, /prazos/i, /fornecedores/i, /data de início/i]) {
      expect(within(pendencias).getAllByText(tema).length).toBeGreaterThan(0);
    }
  });
});
