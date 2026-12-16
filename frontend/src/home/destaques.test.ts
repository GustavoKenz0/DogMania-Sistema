import { describe, expect, it } from "vitest";
import { escolherDestaques, formatarPreco } from "./destaques";

const item = (id: string) => ({ id, nome: `Produto ${id}` });

describe("escolha dos destaques (RN-30)", () => {
  it("0 itens", () => {
    expect(escolherDestaques([])).toEqual([]);
  });

  it("1 item", () => {
    expect(escolherDestaques([item("a")])).toEqual([item("a")]);
  });

  it("mais de 4: mantém a ordem recebida (mais novo primeiro) e corta em 4", () => {
    const itens = ["a", "b", "c", "d", "e"].map(item);
    expect(escolherDestaques(itens).map((p) => p.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("não repete o mesmo produto", () => {
    const itens = ["a", "a", "b"].map(item);
    expect(escolherDestaques(itens).map((p) => p.id)).toEqual(["a", "b"]);
  });
});

describe("formatarPreco (RN-08: sem arredondar)", () => {
  it.each([
    ["199.90", "R$ 199,90"],
    ["0.01", "R$ 0,01"],
    ["5", "R$ 5,00"],
    ["12.5", "R$ 12,50"],
    ["1234.56", "R$ 1.234,56"],
    ["500000.00", "R$ 500.000,00"],
  ])("%s vira %s", (preco, esperado) => {
    expect(formatarPreco(preco)).toBe(esperado);
  });

  it("valor fora do formato do contrato aparece sem conversão enganosa", () => {
    expect(formatarPreco("abc")).toBe("Preço a confirmar");
  });
});
