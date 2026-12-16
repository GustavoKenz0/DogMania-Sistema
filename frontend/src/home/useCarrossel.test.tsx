import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INTERVALO_CARROSSEL_MS, useCarrossel } from "./useCarrossel";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const passar = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("temporizador do carrossel (RN-47)", () => {
  it("intervalo é de 6 segundos", () => {
    expect(INTERVALO_CARROSSEL_MS).toBe(6000);
  });

  it("avança a cada 6 s e volta ao primeiro depois do último", () => {
    const { result } = renderHook(() => useCarrossel(3));
    expect(result.current.indice).toBe(0);
    passar(5999);
    expect(result.current.indice).toBe(0);
    passar(1);
    expect(result.current.indice).toBe(1);
    passar(6000);
    passar(6000);
    expect(result.current.indice).toBe(0);
  });

  it("interação pausa e, ao terminar, retoma com 6 s completos", () => {
    const { result } = renderHook(() => useCarrossel(3));
    passar(4000);
    act(() => result.current.pausar("ponteiro"));
    expect(result.current.avancando).toBe(false);
    passar(20000);
    expect(result.current.indice).toBe(0);
    act(() => result.current.retomar("ponteiro"));
    expect(result.current.avancando).toBe(true);
    passar(5999);
    expect(result.current.indice).toBe(0);
    passar(1);
    expect(result.current.indice).toBe(1);
  });

  it("só retoma quando todas as interações terminam (ponteiro e foco juntos)", () => {
    const { result } = renderHook(() => useCarrossel(3));
    act(() => {
      result.current.pausar("ponteiro");
      result.current.pausar("foco");
    });
    act(() => result.current.retomar("ponteiro"));
    passar(12000);
    expect(result.current.indice).toBe(0);
    act(() => result.current.retomar("foco"));
    passar(6000);
    expect(result.current.indice).toBe(1);
  });

  it("navegar manualmente reinicia a contagem", () => {
    const { result } = renderHook(() => useCarrossel(3));
    passar(5000);
    act(() => result.current.proximo());
    expect(result.current.indice).toBe(1);
    passar(5000);
    expect(result.current.indice).toBe(1);
    passar(1000);
    expect(result.current.indice).toBe(2);
  });

  it("anterior e irPara dão a volta nas pontas", () => {
    const { result } = renderHook(() => useCarrossel(3));
    act(() => result.current.anterior());
    expect(result.current.indice).toBe(2);
    act(() => result.current.irPara(1));
    expect(result.current.indice).toBe(1);
    act(() => result.current.irPara(7));
    expect(result.current.indice).toBe(1);
  });

  it("parada pelo botão não retoma com o fim da interação, só com Retomar", () => {
    const { result } = renderHook(() => useCarrossel(3));
    act(() => result.current.alternarParada());
    expect(result.current.parado).toBe(true);
    act(() => {
      result.current.pausar("ponteiro");
      result.current.retomar("ponteiro");
    });
    passar(30000);
    expect(result.current.indice).toBe(0);
    act(() => result.current.alternarParada());
    passar(6000);
    expect(result.current.indice).toBe(1);
  });

  it("com menos movimento começa parado e não avança sozinho (RNF-30)", () => {
    const { result } = renderHook(() => useCarrossel(3, { movimentoReduzido: true }));
    expect(result.current.parado).toBe(true);
    passar(30000);
    expect(result.current.indice).toBe(0);
    act(() => result.current.proximo());
    expect(result.current.indice).toBe(1);
  });

  it("com 0 ou 1 banner não há avanço", () => {
    const { result } = renderHook(() => useCarrossel(1));
    passar(30000);
    expect(result.current.indice).toBe(0);
    expect(result.current.avancando).toBe(false);
  });
});
