import { useSyncExternalStore } from "react";

const CONSULTA = "(prefers-reduced-motion: reduce)";

function consulta(): MediaQueryList | null {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(CONSULTA)
    : null;
}

function assinar(aoMudar: () => void): () => void {
  const lista = consulta();
  lista?.addEventListener?.("change", aoMudar);
  return () => lista?.removeEventListener?.("change", aoMudar);
}

/** Preferência do sistema por menos movimento (RNF-30), acompanhando mudanças em tempo real. */
export function useMenosMovimento(): boolean {
  return useSyncExternalStore(assinar, () => consulta()?.matches ?? false, () => false);
}
