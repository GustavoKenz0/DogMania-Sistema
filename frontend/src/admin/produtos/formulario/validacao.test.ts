import { describe, expect, it } from "vitest";
import {
  LIMITES,
  comprimento,
  formatarReais,
  normalizarPreco,
  precoParaTela,
  validarDescricao,
  validarNome,
  validarSelo,
  validarUrlImagem,
} from "./validacao";

/** F09 — os mesmos limites do contrato (ProdutoEntrada) e de backend/src/dogmania/domain/valores.py. */
describe("limites do cadastro (RN-06 a RN-08, RN-13, RF-ADM-08)", () => {
  it("são os do contrato e das regras", () => {
    expect(LIMITES).toEqual({
      nomeMin: 2,
      nomeMax: 150,
      descricaoMax: 5000,
      seloMax: 30,
      urlMax: 2048,
    });
  });

  it("conta caracteres como o servidor (pontos de código, não UTF-16)", () => {
    expect(comprimento("🐶🐱")).toBe(2);
    expect(comprimento("Ração")).toBe(5);
  });
});

describe("nome (RN-06)", () => {
  it.each([
    ["", "Informe o nome do produto."],
    ["   ", "Informe o nome do produto."],
    [" a ", "O nome precisa ter pelo menos 2 caracteres."],
    ["x".repeat(151), "O nome pode ter no máximo 150 caracteres."],
  ])("recusa %j", (nome, erro) => {
    expect(validarNome(nome)).toBe(erro);
  });

  it("aceita 2 e 150 caracteres, descontando espaços das bordas", () => {
    expect(validarNome("  ab  ")).toBeUndefined();
    expect(validarNome(`  ${"x".repeat(150)}  `)).toBeUndefined();
    expect(validarNome("🐶🐱")).toBeUndefined();
  });
});

describe("descrição (RN-07)", () => {
  it("é obrigatória e tem no máximo 5.000 caracteres", () => {
    expect(validarDescricao("  ")).toBe("Informe a descrição do produto.");
    expect(validarDescricao("x".repeat(5001))).toBe(
      "A descrição pode ter no máximo 5.000 caracteres.",
    );
    expect(validarDescricao(` ${"x".repeat(5000)} `)).toBeUndefined();
    expect(validarDescricao("🐶".repeat(5000))).toBeUndefined();
  });
});

describe("preço (RN-08): sem arredondar, até R$ 500.000,00", () => {
  it.each([
    ["199,90", "199.90"],
    ["199.9", "199.90"],
    ["199", "199.00"],
    ["0,01", "0.01"],
    ["R$ 1.234,56", "1234.56"],
    [" 1234,5 ", "1234.50"],
    ["1.234", "1234.00"],
    ["500000", "500000.00"],
    ["500.000,00", "500000.00"],
    ["007,10", "7.10"],
    ["10.999,1", "10999.10"],
  ])("%j vira %j", (entrada, esperado) => {
    expect(normalizarPreco(entrada)).toEqual({ ok: true, valor: esperado });
  });

  it.each([
    ["", "Informe o preço."],
    ["0", "O preço precisa ser maior que zero."],
    ["0,00", "O preço precisa ser maior que zero."],
    ["-5", "Informe o preço em reais, por exemplo 199,90."],
    ["abc", "Informe o preço em reais, por exemplo 199,90."],
    ["1e3", "Informe o preço em reais, por exemplo 199,90."],
    ["10,999", "O preço pode ter no máximo duas casas decimais."],
    ["1.23,45", "Informe o preço em reais, por exemplo 199,90."],
    ["1,2,3", "Informe o preço em reais, por exemplo 199,90."],
    ["500000,01", "O preço pode ser no máximo R$ 500.000,00."],
    ["1000000", "O preço pode ser no máximo R$ 500.000,00."],
  ])("recusa %j", (entrada, erro) => {
    expect(normalizarPreco(entrada)).toEqual({ ok: false, erro });
  });

  it.each([
    ["0.500", "O preço pode ter no máximo duas casas decimais."],
    ["0.001", "O preço pode ter no máximo duas casas decimais."],
    ["000.001", "O preço pode ter no máximo duas casas decimais."],
    ["01.234", "O preço pode ter no máximo duas casas decimais."],
    ["0.500,00", "Informe o preço em reais, por exemplo 199,90."],
  ])("zero à esquerda não vira milhar (B1): %j", (entrada, erro) => {
    expect(normalizarPreco(entrada)).toEqual({ ok: false, erro });
  });

  it("ponto seguido de 3 dígitos é milhar, e a tela mostra o valor interpretado", () => {
    expect(normalizarPreco("199.999")).toEqual({ ok: true, valor: "199999.00" });
    expect(formatarReais("199999.00")).toBe("R$ 199.999,00");
    expect(formatarReais("1234.00")).toBe("R$ 1.234,00");
    expect(formatarReais("0.50")).toBe("R$ 0,50");
  });

  it("o valor enviado casa com o padrão do contrato", () => {
    const resultado = normalizarPreco("R$ 499.999,99");
    expect(resultado).toEqual({ ok: true, valor: "499999.99" });
    if (resultado.ok) expect(resultado.valor).toMatch(/^\d{1,6}(\.\d{1,2})?$/);
  });

  it("mostra o preço do servidor no formato da tela", () => {
    expect(precoParaTela("199.90")).toBe("199,90");
    expect(precoParaTela("1234.5")).toBe("1234,50");
    expect(precoParaTela("7")).toBe("7,00");
  });
});

describe("selo (RN-13)", () => {
  it("é opcional e tem no máximo 30 caracteres", () => {
    expect(validarSelo("")).toBeUndefined();
    expect(validarSelo("   ")).toBeUndefined();
    expect(validarSelo(` ${"x".repeat(30)} `)).toBeUndefined();
    expect(validarSelo("x".repeat(31))).toBe("O selo pode ter no máximo 30 caracteres.");
  });
});

describe("endereço da imagem (RN-14, RF-ADM-08)", () => {
  it("aceita HTTPS completo até 2.048 caracteres", () => {
    expect(validarUrlImagem("https://cdn.exemplo.com/a.jpg")).toBeUndefined();
    expect(validarUrlImagem("  https://cdn.exemplo.com/a.jpg  ")).toBeUndefined();
    const longa = `https://cdn.exemplo.com/${"a".repeat(2048 - 24)}`;
    expect(longa).toHaveLength(2048);
    expect(validarUrlImagem(longa)).toBeUndefined();
  });

  it.each([
    ["", "Informe o endereço da imagem."],
    ["http://cdn.exemplo.com/a.jpg", "Use um endereço HTTPS completo (começando com https://)."],
    ["data:image/png;base64,AAAA", "Use um endereço HTTPS completo (começando com https://)."],
    ["javascript:alert(1)", "Use um endereço HTTPS completo (começando com https://)."],
    ["//cdn.exemplo.com/a.jpg", "Use um endereço HTTPS completo (começando com https://)."],
    ["cdn.exemplo.com/a.jpg", "Use um endereço HTTPS completo (começando com https://)."],
    ["https://", "Use um endereço HTTPS completo (começando com https://)."],
    ["HTTPS://CDN.EXEMPLO.COM/A.JPG", undefined],
  ])("%j", (url, erro) => {
    expect(validarUrlImagem(url)).toBe(erro);
  });

  it.each([
    "https://usuario:senha@cdn.exemplo.com/a.jpg",
    "https://usuario@cdn.exemplo.com/a.jpg",
    "https://cdn.exemplo.com\\a.jpg",
    "https://cdn.exemplo.com/a\\b.jpg",
  ])("recusa credenciais e barra invertida (ADR-007): %j", (url) => {
    expect(validarUrlImagem(url)).toBe(
      "O endereço não pode ter usuário, senha nem barra invertida (\\).",
    );
  });

  it("recusa acima de 2.048 caracteres", () => {
    expect(validarUrlImagem(`https://cdn.exemplo.com/${"a".repeat(2048)}`)).toBe(
      "O endereço pode ter no máximo 2.048 caracteres.",
    );
  });
});
