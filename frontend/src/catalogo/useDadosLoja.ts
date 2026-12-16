import { useCallback } from "react";
import { obterLoja } from "../componentes/navegacao/navegacaoApi";
import type { DadosLoja } from "../componentes/navegacao/navegacaoApi";
import { useRecurso } from "../hooks/useRecurso";

const NUNCA_VAZIO = () => false;

/** Dados oficiais da loja (GET /api/loja, RN-35), com o estado da carga. */
export function useRecursoLoja() {
  const carregar = useCallback((sinal: AbortSignal) => obterLoja(sinal), []);
  return useRecurso<DadosLoja>(carregar, { vazio: NUNCA_VAZIO });
}

/** Só os dados, ou `null` enquanto não chegam ou se falharem (o atalho some, não quebra). */
export function useDadosLoja(): DadosLoja | null {
  const { estado } = useRecursoLoja();
  return estado.tipo === "sucesso" ? estado.dados : null;
}
