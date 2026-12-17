import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BUSCA_MAX,
  alterarDisponibilidade,
  enderecoDosFiltros,
  excluirProduto,
  lerFiltros,
  listarProdutosAdmin,
} from "./produtosAdminApi";

const ID = "a0000000-0000-4000-8000-000000000001";

function espiarFetch(status = 200, corpo: unknown = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    status === 204
      ? new Response(null, { status })
      : new Response(JSON.stringify(corpo), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
  );
}

afterEach(() => vi.restoreAllMocks());

describe("filtros da lista no endereço (F08, RN-36)", () => {
  it("sem parâmetros: todos, página 1, sem busca", () => {
    expect(lerFiltros(new URLSearchParams())).toEqual({
      busca: "",
      disponibilidade: "todos",
      pagina: 1,
    });
  });

  it("lê busca, filtro e página válidos", () => {
    const filtros = lerFiltros(
      new URLSearchParams("busca=ra%C3%A7%C3%A3o&disponibilidade=sem_estoque&pagina=3"),
    );
    expect(filtros).toEqual({ busca: "ração", disponibilidade: "sem_estoque", pagina: 3 });
  });

  it("aba Em promoção (RN-13a, ADR-007): só com todos, ida e volta pelo endereço", () => {
    const filtros = lerFiltros(new URLSearchParams("promocao=1"));
    expect(filtros).toEqual({ busca: "", disponibilidade: "todos", pagina: 1, promocao: true });
    expect(enderecoDosFiltros(filtros).toString()).toBe("promocao=1");
    expect(lerFiltros(new URLSearchParams("promocao=1&disponibilidade=a_venda")).promocao).toBeUndefined();
    expect(lerFiltros(new URLSearchParams("promocao=sim")).promocao).toBeUndefined();
  });

  it.each(["xyz", "Todos", ""])("filtro inválido %j volta para todos", (valor) => {
    expect(lerFiltros(new URLSearchParams({ disponibilidade: valor })).disponibilidade).toBe(
      "todos",
    );
  });

  it.each(["abc", "0", "-2", "1.5", "", "1e3"])("página inválida %j volta para 1", (valor) => {
    expect(lerFiltros(new URLSearchParams({ pagina: valor })).pagina).toBe(1);
  });

  it("busca: apara as bordas e corta no limite do contrato", () => {
    const longa = "a".repeat(BUSCA_MAX + 20);
    expect(lerFiltros(new URLSearchParams({ busca: "  gato  " })).busca).toBe("gato");
    expect(lerFiltros(new URLSearchParams({ busca: longa })).busca).toHaveLength(BUSCA_MAX);
  });

  it("o endereço omite os valores padrão", () => {
    expect(enderecoDosFiltros({ busca: "", disponibilidade: "todos", pagina: 1 }).toString()).toBe(
      "",
    );
    expect(
      enderecoDosFiltros({ busca: "osso", disponibilidade: "a_venda", pagina: 2 }).toString(),
    ).toBe("busca=osso&disponibilidade=a_venda&pagina=2");
  });
});

describe("chamadas do contrato (F08, F11, F12)", () => {
  it("lista com busca, filtro e página; sem busca e com 'todos' não manda o vazio", async () => {
    const espiao = espiarFetch(200, { itens: [] });
    await listarProdutosAdmin({ busca: "ração", disponibilidade: "a_venda", pagina: 2 });
    expect(String(espiao.mock.calls[0]?.[0])).toBe(
      "/api/admin/produtos?busca=ra%C3%A7%C3%A3o&disponibilidade=a_venda&pagina=2",
    );
    await listarProdutosAdmin({ busca: "", disponibilidade: "todos", pagina: 1 });
    expect(String(espiao.mock.calls[1]?.[0])).toBe("/api/admin/produtos?disponibilidade=todos&pagina=1");
  });

  it("troca de disponibilidade: PUT com CSRF e o corpo do contrato", async () => {
    const espiao = espiarFetch(200, { id: ID });
    await alterarDisponibilidade("csrf-1", ID, "sem_estoque");
    const [url, init] = espiao.mock.calls[0] ?? [];
    expect(url).toBe(`/api/admin/produtos/${ID}/disponibilidade`);
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("csrf-1");
    expect(JSON.parse(String(init?.body))).toEqual({ disponibilidade: "sem_estoque" });
  });

  it("exclusão: DELETE com CSRF e sem corpo", async () => {
    const espiao = espiarFetch(204);
    await expect(excluirProduto("csrf-1", ID)).resolves.toBeUndefined();
    const [url, init] = espiao.mock.calls[0] ?? [];
    expect(url).toBe(`/api/admin/produtos/${ID}`);
    expect(init?.method).toBe("DELETE");
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("csrf-1");
  });

  it("id que não é UUID não vira caminho (anti-injeção de rota)", async () => {
    const espiao = espiarFetch(204);
    await expect(excluirProduto("csrf-1", "../sessao")).rejects.toThrow();
    await expect(alterarDisponibilidade("csrf-1", "x/y", "a_venda")).rejects.toThrow();
    expect(espiao).not.toHaveBeenCalled();
  });
});
