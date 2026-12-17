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

  it("recarregar volta a mostrar carregando", async () => {
    const { result } = renderHook(() => useRecurso(() => Promise.resolve([1])));
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
    act(() => result.current.recarregar());
    expect(result.current.estado.tipo).toBe("carregando");
    expect(result.current.pendente).toBe(true);
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
  });
});

/** Promessa que o teste resolve ou rejeita quando quiser. */
function adiada<T>() {
  let resolver!: (valor: T) => void;
  const promessa = new Promise<T>((res) => {
    resolver = res;
  });
  return { promessa, resolver };
}

describe("useRecurso: atualizar mantém os dados na tela (S7, RF-COM-04)", () => {
  it("mostra os dados atuais enquanto relê e troca quando a resposta chega", async () => {
    const segunda = adiada<number[]>();
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([1])
      .mockReturnValueOnce(segunda.promessa);
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [1] }));
    expect(result.current.pendente).toBe(false);

    act(() => result.current.atualizar());
    expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [1] });
    expect(result.current.pendente).toBe(true);

    await act(async () => segunda.resolver([1, 2]));
    expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [1, 2] });
    expect(result.current.pendente).toBe(false);
  });

  it("falha ao atualizar vira falha: nunca vazio nem os dados antigos como se fossem novos", async () => {
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([1])
      .mockRejectedValueOnce(new Error("rede"));
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
    act(() => result.current.atualizar());
    await waitFor(() => expect(result.current.estado.tipo).toBe("falha"));
    expect(result.current.pendente).toBe(false);
  });

  it("serviço fora do ar ao atualizar vira indisponível", async () => {
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([1])
      .mockRejectedValueOnce(new ErroApi("indisponivel", "fora", 503));
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
    act(() => result.current.atualizar());
    await waitFor(() => expect(result.current.estado.tipo).toBe("indisponivel"));
  });

  it("mudar as dependências durante a atualização volta a carregando (outros filtros, outros dados)", async () => {
    const pendente = adiada<number[]>();
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([1])
      .mockReturnValue(pendente.promessa);
    const { result, rerender } = renderHook(({ filtro }) => useRecurso(carregar, {}, [filtro]), {
      initialProps: { filtro: "a" },
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
    act(() => result.current.atualizar());
    rerender({ filtro: "b" });
    expect(result.current.estado.tipo).toBe("carregando");
  });
});
