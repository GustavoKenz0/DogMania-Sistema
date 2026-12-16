import { describe, expect, it } from "vitest";
import { estadoInicialMenu, fundoEscurecido, reduzirMenu } from "./estadoMenu";
import type { EstadoMenu } from "./estadoMenu";

const comCategoria = (id: string, listaAberta = false): EstadoMenu => ({ listaAberta, categoriaAberta: id });

describe("estado do menu de categorias (F02)", () => {
  it("começa fechado e sem fundo escurecido", () => {
    expect(estadoInicialMenu).toEqual({ listaAberta: false, categoriaAberta: null });
    expect(fundoEscurecido(estadoInicialMenu)).toBe(false);
  });

  it("abrir uma categoria fecha a anterior (só um painel por vez)", () => {
    const s = reduzirMenu(comCategoria("caes"), { tipo: "abrirCategoria", id: "gatos" });
    expect(s.categoriaAberta).toBe("gatos");
  });

  it("alternar a mesma categoria fecha", () => {
    expect(reduzirMenu(comCategoria("caes"), { tipo: "alternarCategoria", id: "caes" }).categoriaAberta).toBeNull();
    expect(reduzirMenu(estadoInicialMenu, { tipo: "alternarCategoria", id: "caes" }).categoriaAberta).toBe("caes");
  });

  it("fechar categoria só fecha se for a mesma (saída do ponteiro atrasada não fecha outra)", () => {
    expect(reduzirMenu(comCategoria("gatos"), { tipo: "fecharCategoria", id: "caes" }).categoriaAberta).toBe("gatos");
    expect(reduzirMenu(comCategoria("caes"), { tipo: "fecharCategoria", id: "caes" }).categoriaAberta).toBeNull();
  });

  it("lista da tela estreita abre e fecha; ao fechar, fecha o painel junto", () => {
    const aberta = reduzirMenu(estadoInicialMenu, { tipo: "alternarLista" });
    expect(aberta.listaAberta).toBe(true);
    expect(fundoEscurecido(aberta)).toBe(true);
    const fechada = reduzirMenu({ listaAberta: true, categoriaAberta: "caes" }, { tipo: "alternarLista" });
    expect(fechada).toEqual(estadoInicialMenu);
  });

  it("Escape fecha primeiro o painel da categoria e depois a lista", () => {
    const passo1 = reduzirMenu(comCategoria("caes", true), { tipo: "escape" });
    expect(passo1).toEqual({ listaAberta: true, categoriaAberta: null });
    expect(reduzirMenu(passo1, { tipo: "escape" })).toEqual(estadoInicialMenu);
  });

  it("fechar tudo (clique fora ou seleção) volta ao início", () => {
    expect(reduzirMenu(comCategoria("caes", true), { tipo: "fecharTudo" })).toEqual(estadoInicialMenu);
  });

  it("devolve o mesmo objeto quando nada muda (evita renderização à toa)", () => {
    expect(reduzirMenu(estadoInicialMenu, { tipo: "fecharTudo" })).toBe(estadoInicialMenu);
  });

  it("painel aberto escurece o fundo", () => {
    expect(fundoEscurecido(comCategoria("caes"))).toBe(true);
  });
});
