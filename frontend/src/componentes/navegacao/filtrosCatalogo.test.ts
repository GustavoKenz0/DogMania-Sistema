import { describe, expect, it } from "vitest";
import { LIMITE_BUSCA, lerFiltros, urlCatalogo, validarFiltros } from "./filtrosCatalogo";
import type { CategoriaMenu } from "./tipos";

const CAES = "11111111-1111-4111-8111-111111111111";
const GATOS = "22222222-2222-4222-8222-222222222222";
const RACAO_CAES = "33333333-3333-4333-8333-333333333333";
const AREIA = "44444444-4444-4444-8444-444444444444";

const CATEGORIAS: CategoriaMenu[] = [
  { id: CAES, nome: "Cães", subcategorias: [{ id: RACAO_CAES, nome: "Ração" }] },
  { id: GATOS, nome: "Gatos", subcategorias: [{ id: AREIA, nome: "Areias e Banheiros" }] },
];

const params = (texto: string) => new URLSearchParams(texto);

describe("urlCatalogo (destino da navegação, F02)", () => {
  it("sem filtros é o catálogo inteiro (Todos)", () => {
    expect(urlCatalogo({})).toBe("/catalogo");
  });

  it("usa os nomes de parâmetro do contrato, na ordem busca, categoria, subcategoria", () => {
    expect(urlCatalogo({ subcategoria: RACAO_CAES, categoria: CAES, busca: "ração" })).toBe(
      `/catalogo?busca=ra%C3%A7%C3%A3o&categoria=${CAES}&subcategoria=${RACAO_CAES}`,
    );
  });

  it("codifica caracteres especiais da busca", () => {
    expect(urlCatalogo({ busca: "a&b #c?" })).toBe("/catalogo?busca=a%26b+%23c%3F");
  });

  it("apara a busca, corta em 100 caracteres e ignora busca vazia", () => {
    expect(urlCatalogo({ busca: "   " })).toBe("/catalogo");
    expect(urlCatalogo({ busca: ` ${"x".repeat(300)} ` })).toBe(`/catalogo?busca=${"x".repeat(LIMITE_BUSCA)}`);
  });
});

describe("lerFiltros (parâmetros do endereço, F17)", () => {
  it("lê os filtros válidos", () => {
    expect(lerFiltros(params(`busca=coleira&categoria=${CAES}&subcategoria=${RACAO_CAES}`))).toEqual({
      busca: "coleira",
      categoria: CAES,
      subcategoria: RACAO_CAES,
    });
  });

  it("descarta identificador que não é UUID", () => {
    expect(lerFiltros(params("categoria=abc&subcategoria=1"))).toEqual({});
  });

  it("busca vazia ou só com espaços é ignorada; o resto é aparado", () => {
    expect(lerFiltros(params("busca=%20%20"))).toEqual({});
    expect(lerFiltros(params("busca=%20gato%20"))).toEqual({ busca: "gato" });
  });

  it(`corta a busca em ${LIMITE_BUSCA} caracteres (limite do contrato)`, () => {
    const filtros = lerFiltros(params(`busca=${"x".repeat(300)}`));
    expect(filtros.busca).toHaveLength(LIMITE_BUSCA);
  });

  it("UUID em maiúsculas é aceito e normalizado", () => {
    expect(lerFiltros(params(`categoria=${CAES.toUpperCase()}`))).toEqual({ categoria: CAES });
  });
});

describe("validarFiltros (categoria excluída ou inválida, RN-26)", () => {
  it("mantém categoria e subcategoria existentes", () => {
    const f = { busca: "x", categoria: CAES, subcategoria: RACAO_CAES };
    expect(validarFiltros(f, CATEGORIAS)).toEqual(f);
  });

  it("categoria inexistente cai junto com a subcategoria, preservando a busca", () => {
    const outra = "55555555-5555-4555-8555-555555555555";
    expect(validarFiltros({ busca: "x", categoria: outra, subcategoria: RACAO_CAES }, CATEGORIAS)).toEqual({
      busca: "x",
    });
  });

  it("subcategoria de outra categoria é descartada", () => {
    expect(validarFiltros({ categoria: CAES, subcategoria: AREIA }, CATEGORIAS)).toEqual({ categoria: CAES });
  });

  it("subcategoria sozinha vale se existir em alguma categoria", () => {
    expect(validarFiltros({ subcategoria: AREIA }, CATEGORIAS)).toEqual({ subcategoria: AREIA });
    expect(
      validarFiltros({ subcategoria: "66666666-6666-4666-8666-666666666666" }, CATEGORIAS),
    ).toEqual({});
  });
});

describe("filtro de promoção (RN-13a, ADR-007)", () => {
  it("vai e volta pelo endereço como promocao=1", () => {
    expect(urlCatalogo({ promocao: true })).toBe("/catalogo?promocao=1");
    expect(lerFiltros(new URLSearchParams("promocao=1"))).toEqual({ promocao: true });
    expect(lerFiltros(new URLSearchParams("promocao=true"))).toEqual({});
  });

  it("continua valendo quando a categoria do endereço não existe mais", () => {
    expect(validarFiltros({ categoria: "00000000-0000-4000-8000-000000000000", promocao: true }, [])).toEqual({
      promocao: true,
    });
  });
});
