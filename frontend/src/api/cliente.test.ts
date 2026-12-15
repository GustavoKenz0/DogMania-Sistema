import { describe, expect, it, vi } from "vitest";
import { ErroApi, pedir } from "./cliente";

function respostaJson(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("cliente da API", () => {
  it("devolve o JSON em caso de sucesso", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(respostaJson(200, { status: "ok" }));
    await expect(pedir<{ status: string }>("/health/live")).resolves.toEqual({ status: "ok" });
  });

  it("204 devolve undefined", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    await expect(pedir("/api/admin/sessao", { metodo: "DELETE" })).resolves.toBeUndefined();
  });

  it("202 sem corpo é sucesso", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 202 }));
    await expect(pedir("/api/admin/senha/recuperacao", { metodo: "POST" })).resolves.toBeUndefined();
  });

  it("429 é muitas_tentativas (limite de login, RF-COM-03)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      respostaJson(429, { codigo: "muitas_tentativas", mensagem: "Aguarde.", campos: [] }),
    );
    await expect(pedir("/api/admin/sessao", { metodo: "POST", corpo: {} })).rejects.toMatchObject(
      { tipo: "muitas_tentativas", message: "Aguarde." },
    );
  });

  it("falha de rede é indisponível", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(pedir("/api/loja")).rejects.toMatchObject({ tipo: "indisponivel" });
  });

  it.each([502, 503, 504])("%s é indisponível", async (status) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status }));
    await expect(pedir("/api/loja")).rejects.toMatchObject({ tipo: "indisponivel", status });
  });

  it("usa o código e os campos do esquema Erro", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      respostaJson(422, {
        codigo: "dados_invalidos",
        mensagem: "Confira os campos destacados.",
        campos: [{ campo: "preco", mensagem: "precisa ser maior que zero." }],
      }),
    );
    const erro = await pedir("/api/admin/produtos", { metodo: "POST", corpo: {} }).catch(
      (e: unknown) => e,
    );
    expect(erro).toBeInstanceOf(ErroApi);
    expect(erro).toMatchObject({
      tipo: "dados_invalidos",
      status: 422,
      campos: [{ campo: "preco", mensagem: "precisa ser maior que zero." }],
    });
  });

  it("escritas enviam JSON, cookie da mesma origem e o token CSRF", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(respostaJson(201, {}));
    await pedir("/api/admin/categorias", { metodo: "POST", corpo: { nome: "Répteis" }, csrf: "abc" });
    const [, init] = fetch.mock.calls[0] ?? [];
    expect(init?.credentials).toBe("same-origin");
    expect(init?.body).toBe(JSON.stringify({ nome: "Répteis" }));
    const cabecalhos = new Headers(init?.headers);
    expect(cabecalhos.get("X-CSRF-Token")).toBe("abc");
    expect(cabecalhos.get("Content-Type")).toBe("application/json");
  });

  it("monta a query sem parâmetros vazios", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(respostaJson(200, {}));
    await pedir("/api/produtos", { query: { busca: "ração", categoria: undefined, pagina: 2 } });
    expect(fetch.mock.calls[0]?.[0]).toBe("/api/produtos?busca=ra%C3%A7%C3%A3o&pagina=2");
  });
});
