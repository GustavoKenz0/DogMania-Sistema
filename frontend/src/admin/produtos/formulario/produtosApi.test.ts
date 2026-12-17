import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErroApi } from "../../../api/cliente";
import {
  cadastrarProduto,
  editarProduto,
  enviarImagem,
  novaChaveIdempotencia,
  obterProdutoAdmin,
} from "./produtosApi";
import type { ProdutoEntrada } from "./estadoFormulario";
import { XhrFalso, instalarXhrFalso, json } from "./apoioTestes";

const CORPO: ProdutoEntrada = {
  nome: "Ração",
  descricao: "Boa.",
  preco: "10.00",
  categoria_id: "c0000000-0000-4000-8000-000000000001",
  subcategoria_id: null,
  selo: null,
  imagem: { tipo: "url", url: "https://cdn.exemplo.com/a.jpg" },
  disponibilidade: "a_venda",
};


function primeira(espiao: { mock: { calls: Parameters<typeof fetch>[] } }) {
  const chamada = espiao.mock.calls[0];
  if (!chamada) throw new Error("fetch não foi chamado");
  return chamada;
}

describe("chamadas JSON de produto (contrato v0)", () => {
  it("cadastro: POST com CSRF e Idempotency-Key", async () => {
    const espiao = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(201, { id: "p1" }));
    await cadastrarProduto("csrf-1", "chave-1", CORPO);
    const [url, init] = primeira(espiao);
    expect(url).toBe("/api/admin/produtos");
    expect(init?.method).toBe("POST");
    const cabecalhos = new Headers(init?.headers);
    expect(cabecalhos.get("X-CSRF-Token")).toBe("csrf-1");
    expect(cabecalhos.get("Idempotency-Key")).toBe("chave-1");
    expect(JSON.parse(String(init?.body))).toEqual(CORPO);
  });

  it("edição: PUT no id, com CSRF", async () => {
    const espiao = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { id: "p1" }));
    await editarProduto("csrf-1", "a0000000-0000-4000-8000-000000000001", CORPO);
    const [url, init] = primeira(espiao);
    expect(url).toBe("/api/admin/produtos/a0000000-0000-4000-8000-000000000001");
    expect(init?.method).toBe("PUT");
    expect(new Headers(init?.headers).get("X-CSRF-Token")).toBe("csrf-1");
  });

  it("leitura codifica o id do endereço", async () => {
    const espiao = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, {}));
    await obterProdutoAdmin("a/../b");
    expect(primeira(espiao)[0]).toBe("/api/admin/produtos/a%2F..%2Fb");
  });

  it("a chave de idempotência é um UUID novo a cada tentativa", () => {
    const a = novaChaveIdempotencia();
    const b = novaChaveIdempotencia();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
  });
});

describe("enviarImagem (F13, POST /api/admin/imagens)", () => {
  beforeEach(() => {
    instalarXhrFalso();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const foto = () => new File([new Uint8Array([0x89, 0x50])], "a.png", { type: "image/png" });

  it("envia multipart com o campo arquivo, CSRF e informa o progresso", async () => {
    const progresso = vi.fn();
    const promessa = enviarImagem("csrf-1", foto(), { aoProgresso: progresso });
    const xhr = XhrFalso.ultimo;
    expect(xhr.metodo).toBe("POST");
    expect(xhr.url).toBe("/api/admin/imagens");
    expect(xhr.cabecalhos["X-CSRF-Token"]).toBe("csrf-1");
    expect(xhr.cabecalhos["Accept"]).toBe("application/json");
    expect(xhr.corpo).toBeInstanceOf(FormData);
    expect((xhr.corpo as FormData).get("arquivo")).toBeInstanceOf(File);
    xhr.progresso(50, 100);
    expect(progresso).toHaveBeenCalledWith(50);
    xhr.responder(201, { chave: "produtos/a.webp", url: "/imagens/produtos/a.webp" });
    await expect(promessa).resolves.toEqual({
      chave: "produtos/a.webp",
      url: "/imagens/produtos/a.webp",
    });
  });

  it.each([
    [401, "nao_autenticado"],
    [403, "proibido"],
    [413, "dados_invalidos"],
    [422, "dados_invalidos"],
    [501, "erro"],
    [503, "indisponivel"],
  ])("status %i vira ErroApi %s com a mensagem do servidor", async (status, tipo) => {
    const promessa = enviarImagem("csrf-1", foto());
    XhrFalso.ultimo.responder(status, {
      codigo: "x",
      mensagem: "Mensagem do servidor.",
      campos: [{ campo: "arquivo", mensagem: "inválido" }],
    });
    const erro = await promessa.catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroApi);
    expect((erro as ErroApi).tipo).toBe(tipo);
    expect((erro as ErroApi).status).toBe(status);
    expect((erro as ErroApi).message).toBe("Mensagem do servidor.");
  });

  it("aceita só 201: 200 é falha", async () => {
    const promessa = enviarImagem("csrf-1", foto());
    XhrFalso.ultimo.responder(200, { chave: "a.webp", url: "/imagens/a.webp" });
    await expect(promessa).rejects.toBeInstanceOf(ErroApi);
  });

  it("tempo esgotado tem mensagem própria", async () => {
    const promessa = enviarImagem("csrf-1", foto());
    expect(XhrFalso.ultimo.timeout).toBeGreaterThan(0);
    XhrFalso.ultimo.expirar();
    const erro = (await promessa.catch((e: unknown) => e)) as ErroApi;
    expect(erro.codigo).toBe("tempo_esgotado");
    expect(erro.message).toBe("O envio da imagem demorou demais. Confira a conexão e tente de novo.");
  });

  it("201 sem chave e url válidas é falha, não sucesso", async () => {
    const promessa = enviarImagem("csrf-1", foto());
    XhrFalso.ultimo.responder(201, { chave: "" });
    await expect(promessa).rejects.toBeInstanceOf(ErroApi);
  });

  it("queda de rede vira indisponível", async () => {
    const promessa = enviarImagem("csrf-1", foto());
    XhrFalso.ultimo.falharRede();
    const erro = (await promessa.catch((e: unknown) => e)) as ErroApi;
    expect(erro.tipo).toBe("indisponivel");
  });

  it("cancelar pelo sinal aborta o envio", async () => {
    const controle = new AbortController();
    const promessa = enviarImagem("csrf-1", foto(), { sinal: controle.signal });
    controle.abort();
    expect(XhrFalso.ultimo.abortado).toBe(true);
    await expect(promessa).rejects.toMatchObject({ name: "AbortError" });
  });
});
