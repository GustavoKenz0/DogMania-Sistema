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

  it("falha ao atualizar mantém os dados marcados como desatualizados, nunca como confirmados", async () => {
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([1])
      .mockRejectedValueOnce(new Error("rede"));
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
    act(() => result.current.atualizar());
    await waitFor(() =>
      expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [1], desatualizado: "falha" }),
    );
    expect(result.current.pendente).toBe(false);
  });

  it("serviço fora do ar ao atualizar também marca os dados como desatualizados", async () => {
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([1])
      .mockRejectedValueOnce(new ErroApi("indisponivel", "fora", 503));
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
    act(() => result.current.atualizar());
    await waitFor(() =>
      expect(result.current.estado).toEqual({
        tipo: "sucesso",
        dados: [1],
        desatualizado: "indisponivel",
      }),
    );
  });

  it("nova tentativa com sucesso substitui os dados e tira a marca de desatualizado", async () => {
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([1])
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce([2]);
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
    act(() => result.current.atualizar());
    await waitFor(() => expect(result.current.estado).toHaveProperty("desatualizado", "falha"));
    act(() => result.current.atualizar());
    // Enquanto a nova tentativa não volta, os dados e o aviso continuam.
    expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [1], desatualizado: "falha" });
    await waitFor(() => expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [2] }));
  });

  it("sem dados anteriores (vazio), a falha ao atualizar é falha comum", async () => {
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("rede"));
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado.tipo).toBe("vazio"));
    act(() => result.current.atualizar());
    expect(result.current.estado.tipo).toBe("vazio");
    await waitFor(() => expect(result.current.estado.tipo).toBe("falha"));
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

  it("falha com outros parâmetros não reaproveita dados da consulta anterior", async () => {
    const carregar = vi
      .fn<() => Promise<number[]>>()
      .mockResolvedValueOnce([1])
      .mockRejectedValueOnce(new Error("rede"));
    const { result, rerender } = renderHook(({ filtro }) => useRecurso(carregar, {}, [filtro]), {
      initialProps: { filtro: "a" },
    });
    await waitFor(() => expect(result.current.estado.tipo).toBe("sucesso"));
    rerender({ filtro: "b" });
    await waitFor(() => expect(result.current.estado.tipo).toBe("falha"));
  });
});

describe("useRecurso: cancelamento e ordem das respostas", () => {
  it("nova atualização cancela a anterior e a resposta antiga não sobrescreve a nova", async () => {
    const lenta = adiada<number[]>();
    const rapida = adiada<number[]>();
    const sinais: AbortSignal[] = [];
    const respostas = [Promise.resolve([0]), lenta.promessa, rapida.promessa];
    const carregar = vi.fn((sinal: AbortSignal) => {
      sinais.push(sinal);
      return respostas.shift() ?? Promise.resolve([9]);
    });
    const { result } = renderHook(() => useRecurso(carregar));
    await waitFor(() => expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [0] }));

    act(() => result.current.atualizar());
    act(() => result.current.atualizar());
    expect(sinais[1]?.aborted).toBe(true);
    expect(sinais[2]?.aborted).toBe(false);

    await act(async () => rapida.resolver([2]));
    await act(async () => lenta.resolver([1]));
    expect(result.current.estado).toEqual({ tipo: "sucesso", dados: [2] });
  });

  it("mudar os parâmetros cancela o pedido em andamento", async () => {
    const sinais: AbortSignal[] = [];
    const carregar = vi.fn((sinal: AbortSignal) => {
      sinais.push(sinal);
      return new Promise<number[]>(() => {});
    });
    const { rerender } = renderHook(({ filtro }) => useRecurso(carregar, {}, [filtro]), {
      initialProps: { filtro: "a" },
    });
    rerender({ filtro: "b" });
    expect(sinais[0]?.aborted).toBe(true);
    expect(sinais[1]?.aborted).toBe(false);
  });

  it("sair da tela cancela o pedido em andamento", () => {
    const sinais: AbortSignal[] = [];
    const carregar = vi.fn((sinal: AbortSignal) => {
      sinais.push(sinal);
      return new Promise<number[]>(() => {});
    });
    const { unmount } = renderHook(() => useRecurso(carregar));
    unmount();
    expect(sinais[0]?.aborted).toBe(true);
  });
});
