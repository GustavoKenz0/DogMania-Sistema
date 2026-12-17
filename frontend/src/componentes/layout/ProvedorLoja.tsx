import { createContext, useCallback, useContext } from "react";
import type { ReactNode } from "react";
import { useRecurso } from "../../hooks/useRecurso";
import { obterLoja } from "../navegacao/navegacaoApi";
import type { DadosLoja } from "../navegacao/navegacaoApi";

const NUNCA_VAZIO = () => false;

type RecursoLoja = ReturnType<typeof useRecurso<DadosLoja>>;

const ContextoLoja = createContext<RecursoLoja | null>(null);

/**
 * Dados oficiais da loja (GET /api/loja, RN-35) carregados uma vez para o site público
 * inteiro (S9, ADR-006). Fica no `Layout`: cabeçalho, páginas e rodapé leem o mesmo estado,
 * e a navegação entre rotas públicas reaproveita os dados sem nova solicitação. Uma nova
 * tentativa feita por qualquer consumidor atualiza todos. O painel não usa o `Layout` e não
 * faz essa carga.
 */
export function ProvedorLoja({ children }: { children: ReactNode }) {
  const carregar = useCallback((sinal: AbortSignal) => obterLoja(sinal), []);
  const recurso = useRecurso<DadosLoja>(carregar, { vazio: NUNCA_VAZIO });
  return <ContextoLoja.Provider value={recurso}>{children}</ContextoLoja.Provider>;
}

/** Dados da loja com o estado da carga (carregando, sucesso, falha, indisponível) e a nova tentativa. */
export function useRecursoLoja(): RecursoLoja {
  const recurso = useContext(ContextoLoja);
  if (!recurso) {
    throw new Error("useRecursoLoja precisa estar dentro do ProvedorLoja (Layout do site público).");
  }
  return recurso;
}

/** Só os dados, ou `null` enquanto não chegam ou se falharem (o atalho some, não quebra). */
export function useDadosLoja(): DadosLoja | null {
  const { estado } = useRecursoLoja();
  return estado.tipo === "sucesso" ? estado.dados : null;
}
