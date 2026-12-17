import { describe, expect, it } from "vitest";
import { ErroApi } from "../../api/cliente";
import {
  lerPaginaAuditoria,
  dataEmBrasilia,
  diferencas,
  escreverFiltros,
  formatarDataHora,
  lerFiltros,
  limitesPeriodo,
  paraConsulta,
  textoValor,
  validarPeriodo,
} from "./historicoApi";

// 16/12/2026 12:00 em Brasília (UTC-3).
const AGORA = new Date("2026-12-16T15:00:00Z");
const ITEM = "c0000000-0000-4000-8000-000000000001";

describe("datas no fuso de Brasília (RN-38)", () => {
  it("formata data e hora em pt-BR no horário de Brasília", () => {
    expect(formatarDataHora("2026-12-16T17:30:00Z")).toBe("16/12/2026, 14:30");
    // 01:10 UTC ainda é o dia anterior em Brasília.
    expect(formatarDataHora("2026-12-16T01:10:00Z")).toBe("15/12/2026, 22:10");
  });

  it("data de hoje em Brasília, não em UTC", () => {
    expect(dataEmBrasilia(new Date("2026-12-17T02:00:00Z"))).toBe("2026-12-16");
  });

  it("o período vai dos últimos 14 dias até hoje", () => {
    expect(limitesPeriodo(AGORA)).toEqual({ min: "2026-12-02", max: "2026-12-16" });
  });
});

describe("filtros no endereço (F17: recarregar preserva os válidos)", () => {
  it("lê os filtros válidos", () => {
    const params = new URLSearchParams(
      `de=2026-12-10&ate=2026-12-12&acao=edicao&tipo=categoria&item=${ITEM}&pagina=2`,
    );
    expect(lerFiltros(params, AGORA)).toEqual({
      de: "2026-12-10",
      ate: "2026-12-12",
      acao: "edicao",
      tipo: "categoria",
      item: ITEM,
      pagina: 2,
    });
  });

  it("ignora valores inválidos sem erro", () => {
    const params = new URLSearchParams(
      "de=2020-01-01&ate=amanha&acao=apagar&tipo=cliente&item=xyz&pagina=-3",
    );
    expect(lerFiltros(params, AGORA)).toEqual({ pagina: 1 });
  });

  it("ignora período invertido", () => {
    const params = new URLSearchParams("de=2026-12-12&ate=2026-12-10");
    expect(lerFiltros(params, AGORA)).toEqual({ pagina: 1 });
  });

  it("escreve só o que foi escolhido; página 1 não aparece", () => {
    expect(escreverFiltros({ acao: "exclusao", pagina: 1 }).toString()).toBe("acao=exclusao");
    expect(escreverFiltros({ de: "2026-12-10", tipo: "produto", pagina: 3 }).toString()).toBe(
      "de=2026-12-10&tipo=produto&pagina=3",
    );
  });

  it("vira a consulta do contrato com o dia inteiro em Brasília", () => {
    expect(
      paraConsulta({
        de: "2026-12-10",
        ate: "2026-12-12",
        acao: "edicao",
        tipo: "categoria",
        item: ITEM,
        pagina: 2,
      }),
    ).toEqual({
      inicio: "2026-12-10T00:00:00-03:00",
      fim: "2026-12-12T23:59:59.999-03:00",
      acao: "edicao",
      tipo_item: "categoria",
      item_id: ITEM,
      pagina: 2,
    });
    expect(paraConsulta({ pagina: 1 })).toEqual({ pagina: 1 });
  });
});

describe("validação do período no formulário", () => {
  it("aceita período dentro dos 14 dias", () => {
    expect(validarPeriodo("2026-12-02", "2026-12-16", AGORA)).toEqual({});
    expect(validarPeriodo("", "", AGORA)).toEqual({});
  });

  it("recusa início depois do fim", () => {
    expect(validarPeriodo("2026-12-12", "2026-12-10", AGORA).de).toBe(
      "A data inicial precisa ser igual ou anterior à final.",
    );
  });

  it("recusa datas fora dos últimos 14 dias", () => {
    expect(validarPeriodo("2026-12-01", "", AGORA).de).toBe(
      "O histórico guarda só os últimos 14 dias (desde 02/12/2026).",
    );
    expect(validarPeriodo("", "2026-12-17", AGORA).ate).toBe(
      "A data final não pode ser depois de hoje.",
    );
  });
});

describe("antes e depois legíveis (sem JSON cru)", () => {
  it("texto de cada tipo de valor", () => {
    expect(textoValor(null)).toBeNull();
    expect(textoValor(undefined)).toBeNull();
    expect(textoValor("")).toBeNull();
    expect(textoValor("Cães")).toBe("Cães");
    expect(textoValor(3)).toBe("3");
    expect(textoValor(true)).toBe("Sim");
    expect(textoValor(false)).toBe("Não");
    expect(textoValor(["Cães", "Gatos"])).toBe("Cães, Gatos");
    expect(textoValor({ id: "x", nome: "Rações › Ração para cães" })).toBe(
      "Rações › Ração para cães",
    );
    expect(textoValor({ largura: 10, altura: 20 })).toBe("largura: 10; altura: 20");
  });

  it("edição mostra só os campos que mudaram", () => {
    expect(
      diferencas({ nome: "Cães", categoria: "Pets" }, { nome: "Cachorros", categoria: "Pets" }),
    ).toEqual([{ campo: "nome", rotulo: "Nome", antes: "Cães", depois: "Cachorros" }]);
  });

  it("cadastro e exclusão mostram todos os campos do lado existente", () => {
    expect(diferencas(null, { nome: "Répteis" })).toEqual([
      { campo: "nome", rotulo: "Nome", antes: null, depois: "Répteis" },
    ]);
    expect(diferencas({ nome: "Perfumes", categoria: "Higiene" }, null)).toEqual([
      { campo: "nome", rotulo: "Nome", antes: "Perfumes", depois: null },
      { campo: "categoria", rotulo: "Categoria", antes: "Higiene", depois: null },
    ]);
  });

  it("ligação de subcategoria e campos desconhecidos têm rótulo legível", () => {
    expect(
      diferencas({ ligada_a: null }, { ligada_a: { id: "s3", nome: "Rações › Ração para cães" } }),
    ).toEqual([
      {
        campo: "ligada_a",
        rotulo: "Também aparece em",
        antes: null,
        depois: "Rações › Ração para cães",
      },
    ]);
    expect(diferencas({ preco_promocional: "9.90" }, { preco_promocional: "8.90" })[0]?.rotulo).toBe(
      "Preco promocional",
    );
  });

  it("valores de produto no idioma da loja (RN-18, preço em texto decimal)", () => {
    expect(
      diferencas(
        { disponibilidade: "a_venda", preco: "199.9" },
        { disponibilidade: "sem_estoque", preco: "1299.90" },
      ),
    ).toEqual([
      { campo: "disponibilidade", rotulo: "Disponibilidade", antes: "À venda", depois: "Sem estoque" },
      { campo: "preco", rotulo: "Preço", antes: "R$ 199,90", depois: "R$ 1.299,90" },
    ]);
  });

  it("sem valores dos dois lados, nada a mostrar", () => {
    expect(diferencas(null, null)).toEqual([]);
  });
});

describe("revisão: período, datas e premissas", () => {
  it("o fuso fixo -03:00 continua valendo para America/Sao_Paulo (falha se voltar o horário de verão)", () => {
    const deslocamento = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      timeZoneName: "longOffset",
    });
    const ano = new Date().getUTCFullYear();
    for (const a of [ano, ano + 1]) {
      for (let mes = 0; mes < 12; mes++) {
        const nome = deslocamento
          .formatToParts(new Date(Date.UTC(a, mes, 15, 12)))
          .find((p) => p.type === "timeZoneName")?.value;
        expect(nome).toBe("GMT-03:00");
      }
    }
  });

  it("uma data final inválida não derruba a inicial válida (e vice-versa)", () => {
    expect(lerFiltros(new URLSearchParams("de=2026-12-10&ate=amanha"), AGORA)).toEqual({
      de: "2026-12-10",
      pagina: 1,
    });
    expect(lerFiltros(new URLSearchParams("de=2020-01-01&ate=2026-12-12"), AGORA)).toEqual({
      ate: "2026-12-12",
      pagina: 1,
    });
  });

  it("data inexistente no endereço é ignorada", () => {
    const marco = new Date("2027-03-10T15:00:00Z");
    expect(lerFiltros(new URLSearchParams("de=2027-02-30&ate=2027-03-31"), marco)).toEqual({
      pagina: 1,
    });
    expect(validarPeriodo("2027-02-30", "", marco).de).toBeDefined();
  });

  it("os dois lados da meia-noite em Brasília mudam a janela", () => {
    const antes = new Date("2026-12-17T02:55:00Z"); // 16/12 23:55
    const depois = new Date("2026-12-17T03:05:00Z"); // 17/12 00:05
    expect(lerFiltros(new URLSearchParams("de=2026-12-17"), antes)).toEqual({ pagina: 1 });
    expect(lerFiltros(new URLSearchParams("de=2026-12-17"), depois)).toEqual({
      de: "2026-12-17",
      pagina: 1,
    });
    expect(lerFiltros(new URLSearchParams("de=2026-12-02"), antes).de).toBe("2026-12-02");
    expect(lerFiltros(new URLSearchParams("de=2026-12-02"), depois).de).toBeUndefined();
  });

  it("campos __proto__ e constructor viram rótulos de texto, sem herdar do protótipo", () => {
    const antes = JSON.parse(String.raw`{"__proto__": "a", "constructor": "b", "toString": "c"}`) as Record<string, unknown>;
    const depois = JSON.parse(String.raw`{"__proto__": "x", "constructor": "y", "toString": "z"}`) as Record<string, unknown>;
    expect(diferencas(antes, depois)).toEqual([
      { campo: "__proto__", rotulo: "Proto", antes: "a", depois: "x" },
      { campo: "constructor", rotulo: "Constructor", antes: "b", depois: "y" },
      { campo: "toString", rotulo: "ToString", antes: "c", depois: "z" },
    ]);
    expect(
      diferencas({ disponibilidade: "constructor" }, { disponibilidade: "__proto__" }),
    ).toEqual([
      { campo: "disponibilidade", rotulo: "Disponibilidade", antes: "constructor", depois: "__proto__" },
    ]);
  });
});

describe("revisão: resposta malformada é falha, nunca carregando para sempre", () => {
  const registro = {
    id: "1",
    ocorrido_em: "2026-12-16T17:30:00Z",
    conta_papel: "ADMIN",
    acao: "edicao",
    tipo_item: "categoria",
    item_id: "c1",
    item_nome: "Cães",
    antes: null,
    depois: { nome: "Cães" },
  };
  const pagina = { itens: [registro], total: 1, pagina: 1, tamanho: 24, total_paginas: 1 };

  it("aceita a página do contrato", () => {
    expect(lerPaginaAuditoria(pagina)).toEqual(pagina);
  });

  it.each([
    ["nulo", null],
    ["HTML", "<html>"],
    ["sem itens", { ...pagina, itens: undefined }],
    ["itens não lista", { ...pagina, itens: {} }],
    ["total não inteiro", { ...pagina, total: "1" }],
    ["registro sem nome", { ...pagina, itens: [{ ...registro, item_nome: 3 }] }],
    ["antes como lista", { ...pagina, itens: [{ ...registro, antes: [1] }] }],
    ["registro nulo", { ...pagina, itens: [null] }],
  ])("recusa %s", (_nome, dados) => {
    expect(() => lerPaginaAuditoria(dados)).toThrow(ErroApi);
  });
});
