import { useCallback, useEffect, useState } from "react";

/** RN-47: o carrossel avança sozinho a cada 6 segundos. */
export const INTERVALO_CARROSSEL_MS = 6000;

/** Motivos de pausa temporária: a interação termina e o avanço retoma (RN-47). */
export type MotivoPausa = "ponteiro" | "foco" | "toque";

interface Opcoes {
  intervaloMs?: number;
  /** Preferência do sistema por menos movimento (RNF-30): começa parado. */
  movimentoReduzido?: boolean;
}

/**
 * Estado do carrossel. `parado` é a parada pedida pelo botão (ou pela preferência de menos movimento) e
 * só termina com `alternarParada`; `pausas` são interações em andamento. Cada troca de banner reinicia
 * a contagem de 6 s.
 */
export function useCarrossel(total: number, opcoes: Opcoes = {}) {
  const { intervaloMs = INTERVALO_CARROSSEL_MS, movimentoReduzido = false } = opcoes;
  const [indice, setIndice] = useState(0);
  const [pausas, setPausas] = useState<ReadonlySet<MotivoPausa>>(() => new Set());
  const [paradaEscolhida, setParadaEscolhida] = useState<boolean | null>(null);
  // Enquanto o visitante não escolher, vale a preferência do sistema.
  const parado = paradaEscolhida ?? movimentoReduzido;
  const avancando = total > 1 && !parado && pausas.size === 0;

  useEffect(() => {
    if (!avancando) return;
    const id = window.setTimeout(() => setIndice((i) => (i + 1) % total), intervaloMs);
    return () => window.clearTimeout(id);
  }, [avancando, indice, intervaloMs, total]);

  const irPara = useCallback(
    (alvo: number) => {
      if (Number.isInteger(alvo) && alvo >= 0 && alvo < total) setIndice(alvo);
    },
    [total],
  );
  const proximo = useCallback(() => setIndice((i) => (total > 0 ? (i + 1) % total : 0)), [total]);
  const anterior = useCallback(() => setIndice((i) => (total > 0 ? (i - 1 + total) % total : 0)), [total]);

  const pausar = useCallback((motivo: MotivoPausa) => {
    setPausas((atuais) => (atuais.has(motivo) ? atuais : new Set(atuais).add(motivo)));
  }, []);
  const retomar = useCallback((motivo: MotivoPausa) => {
    setPausas((atuais) => {
      if (!atuais.has(motivo)) return atuais;
      const novas = new Set(atuais);
      novas.delete(motivo);
      return novas;
    });
  }, []);
  const alternarParada = useCallback(() => setParadaEscolhida(!parado), [parado]);

  return { indice, irPara, proximo, anterior, pausar, retomar, parado, alternarParada, avancando };
}
