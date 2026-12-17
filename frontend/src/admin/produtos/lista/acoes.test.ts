import { describe, expect, it } from "vitest";
import { ErroApi } from "../../../api/cliente";
import {
  MENSAGEM_CSRF,
  MENSAGEM_INCERTO,
  MENSAGEM_NAO_EXISTE,
  desfechoDoErro,
  sucessoDisponibilidade,
} from "./acoes";

describe("desfecho das escritas da lista (F11, F12)", () => {
  it("401 derruba a sessão", () => {
    expect(desfechoDoErro(new ErroApi("nao_autenticado", "x", 401), "salvar")).toEqual({
      tipo: "sem_acesso",
    });
  });

  it("404: o produto não existe mais e a lista é relida", () => {
    expect(desfechoDoErro(new ErroApi("nao_encontrado", "x", 404), "excluir")).toEqual({
      tipo: "recarregar",
      mensagem: MENSAGEM_NAO_EXISTE,
    });
  });

  it("resultado incerto relê a lista e pede para conferir", () => {
    const erro = new ErroApi("indisponivel", "x", 504, null, [], true);
    expect(desfechoDoErro(erro, "salvar")).toEqual({ tipo: "recarregar", mensagem: MENSAGEM_INCERTO });
  });

  it("503 antes de gravar: nada foi alterado, com o verbo da ação", () => {
    const erro = new ErroApi("indisponivel", "x", 503);
    expect(desfechoDoErro(erro, "salvar")).toEqual({
      tipo: "mensagem",
      mensagem: "Não foi possível salvar agora. Nada foi alterado; tente de novo em instantes.",
    });
    expect(desfechoDoErro(erro, "excluir")).toEqual({
      tipo: "mensagem",
      mensagem: "Não foi possível excluir agora. Nada foi alterado; tente de novo em instantes.",
    });
  });

  it("403 é CSRF: pede para recarregar a página", () => {
    expect(desfechoDoErro(new ErroApi("proibido", "x", 403), "salvar")).toEqual({
      tipo: "mensagem",
      mensagem: MENSAGEM_CSRF,
    });
  });

  it.each([
    ["conflito", 409],
    ["dados_invalidos", 422],
  ] as const)("%s mostra a mensagem do servidor", (tipo, status) => {
    expect(desfechoDoErro(new ErroApi(tipo, "Recusado pelo servidor.", status), "salvar")).toEqual({
      tipo: "mensagem",
      mensagem: "Recusado pelo servidor.",
    });
  });

  it("erro desconhecido não finge sucesso", () => {
    expect(desfechoDoErro(new Error("boom"), "excluir")).toEqual({
      tipo: "mensagem",
      mensagem: "Não foi possível excluir. Tente novamente.",
    });
  });
});

describe("mensagens de sucesso (RN-19, RN-20)", () => {
  it("Sem estoque diz que saiu do site", () => {
    expect(sucessoDisponibilidade("Osso", "sem_estoque")).toBe(
      "Osso agora está Sem estoque e não aparece no site.",
    );
  });
  it("À venda diz que voltou ao site", () => {
    expect(sucessoDisponibilidade("Osso", "a_venda")).toBe(
      "Osso voltou a ficar À venda e aparece no site.",
    );
  });
});
