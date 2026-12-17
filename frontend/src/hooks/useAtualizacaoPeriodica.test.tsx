import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAtualizacaoPeriodica } from "./useAtualizacaoPeriodica";

const INTERVALO = 60_000;

function definirAbaOculta(oculta: boolean) {
  Object.defineProperty(document, "hidden", {
    configurable: true,
    get: () => oculta,
  });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (oculta ? "hidden" : "visible"),
  });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

const passar = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function montar(ocupadoInicial = false) {
  const atualizar = vi.fn();
  const hook = renderHook(
    ({ ocupado }) => useAtualizacaoPeriodica(atualizar, ocupado, INTERVALO),
    { initialProps: { ocupado: ocupadoInicial } },
  );
  return { atualizar, ...hook };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  // Volta aos getters do protótipo (aba visível no jsdom).
  delete (document as { hidden?: boolean }).hidden;
  delete (document as { visibilityState?: string }).visibilityState;
});

describe("useAtualizacaoPeriodica (RF-COM-04)", () => {
  it("atualiza depois do intervalo, nem antes", () => {
    const { atualizar } = montar();
    passar(INTERVALO - 1);
    expect(atualizar).not.toHaveBeenCalled();
    passar(1);
    expect(atualizar).toHaveBeenCalledTimes(1);
  });

  it("não agenda enquanto há pedido em andamento: nunca dois pedidos ao mesmo tempo", () => {
    const { atualizar, rerender } = montar();
    passar(INTERVALO);
    expect(atualizar).toHaveBeenCalledTimes(1);
    rerender({ ocupado: true });
    passar(INTERVALO * 5);
    expect(atualizar).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("o próximo intervalo conta a partir do fim do pedido anterior", () => {
    const { atualizar, rerender } = montar(true);
    passar(INTERVALO * 2);
    expect(atualizar).not.toHaveBeenCalled();
    rerender({ ocupado: false });
    passar(INTERVALO - 1);
    expect(atualizar).not.toHaveBeenCalled();
    passar(1);
    expect(atualizar).toHaveBeenCalledTimes(1);
  });

  it("aba oculta não consulta nem mantém relógio", () => {
    const { atualizar } = montar();
    definirAbaOculta(true);
    passar(INTERVALO * 10);
    expect(atualizar).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ao voltar depois do intervalo, atualiza uma vez na hora e retoma o ritmo", () => {
    const { atualizar, rerender } = montar();
    passar(INTERVALO / 2);
    definirAbaOculta(true);
    passar(INTERVALO * 3);
    definirAbaOculta(false);
    passar(0);
    expect(atualizar).toHaveBeenCalledTimes(1);
    // O pedido acontece e termina; o ritmo volta a ser um por intervalo.
    rerender({ ocupado: true });
    rerender({ ocupado: false });
    passar(INTERVALO - 1);
    expect(atualizar).toHaveBeenCalledTimes(1);
    passar(1);
    expect(atualizar).toHaveBeenCalledTimes(2);
  });

  it("ao voltar antes do intervalo, espera só o tempo que falta", () => {
    const { atualizar } = montar();
    passar(20_000);
    definirAbaOculta(true);
    passar(10_000);
    definirAbaOculta(false);
    passar(29_999);
    expect(atualizar).not.toHaveBeenCalled();
    passar(1);
    expect(atualizar).toHaveBeenCalledTimes(1);
  });

  it("desmontar não deixa relógio nem ouvinte para trás", () => {
    const remover = vi.spyOn(document, "removeEventListener");
    const { atualizar, unmount } = montar();
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(remover).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );
    passar(INTERVALO * 3);
    expect(atualizar).not.toHaveBeenCalled();
  });

  it("usa sempre a função mais recente sem reiniciar o relógio", () => {
    const primeira = vi.fn();
    const segunda = vi.fn();
    const { rerender } = renderHook(
      ({ atualizar }) => useAtualizacaoPeriodica(atualizar, false, INTERVALO),
      { initialProps: { atualizar: primeira } },
    );
    passar(INTERVALO / 2);
    rerender({ atualizar: segunda });
    passar(INTERVALO / 2);
    expect(primeira).not.toHaveBeenCalled();
    expect(segunda).toHaveBeenCalledTimes(1);
  });
});
