import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ErroApi } from "../api/cliente";
import { useRecurso } from "./useRecurso";

describe("useRecurso", () => {
  it("vai de carregando a sucesso", async () => {
    const { result } = renderHook(() => useRecurso(() => Promise.resolve([1, 2])));
    expect(result.current.estado.tipo).toBe("carregando");
    await waitFor(() => expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [1, 2] }));
  });

  it("lista vazia vira estado vazio", async () => {
    const { result } = renderHook(() => useRecurso(() => Promise.resolve([])));
    await waitFor(() => expect(result.current.estado.tipo).toBe("vazio"));
  });

  it("critério de vazio pode ser informado", async () => {
    const { result } = renderHook(() =>
      useRecurso(() => Promise.resolve({ total: 0 }), { vazio: (d) => d.total === 0 }),
    );
    await waitFor(() => expect(result.current.estado.tipo).toBe("vazio"));
  });

  it("serviço fora do ar vira indisponível", async () => {
    const { result } = renderHook(() =>
      useRecurso(() => Promise.reject(new ErroApi("indisponivel", "fora", 503))),
    );
    await waitFor(() => expect(result.current.estado.tipo).toBe("indisponivel"));
  });

  it("outros erros viram falha com mensagem segura", async () => {
    const { result } = renderHook(() => useRecurso(() => Promise.reject(new Error("stack"))));
    await waitFor(() =>
      expect(result.current.estado).toEqual({
        tipo: "falha",
        mensagem: "Não foi possível carregar. Tente novamente.",
      }),
    );
  });

  it("recarregar tenta de novo", async () => {
    const carregar = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("x"))
      .mockResolvedValueOnce("ok");
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado.tipo).toBe("falha"));
    act(() => result.current.recarregar());
    await waitFor(() => expect(result.current.estado).toEqual({ tipo: "sucesso", dados: "ok" }));
    expect(carregar).toHaveBeenCalledTimes(2);
  });
});
