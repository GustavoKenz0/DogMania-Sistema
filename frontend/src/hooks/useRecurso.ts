import { useCallback, useEffect, useState } from "react";
import { ErroApi } from "../api/cliente";

/** Estados obrigatórios de toda tela (F17): erro nunca vira vazio nem sucesso. */
export type EstadoRecurso<T> =
  | { tipo: "carregando" }
  | { tipo: "sucesso"; dados: T }
  | { tipo: "vazio" }
  | { tipo: "falha"; mensagem: string }
  | { tipo: "indisponivel" };

export interface OpcoesRecurso<T> {
  /** Quando os dados contam como "vazio". Padrão: lista sem itens. */
  vazio?: (dados: T) => boolean;
}

const MENSAGEM_FALHA = "Não foi possível carregar. Tente novamente.";

function vazioPadrao(dados: unknown): boolean {
  return Array.isArray(dados) && dados.length === 0;
}

function estadoDoErro<T>(erro: unknown): EstadoRecurso<T> {
  if (erro instanceof ErroApi && erro.tipo === "indisponivel") return { tipo: "indisponivel" };
  return { tipo: "falha", mensagem: MENSAGEM_FALHA };
}

function mesmasDependencias(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((valor, i) => Object.is(valor, b[i]));
}

interface Resultado<T> {
  chave: readonly unknown[];
  estado: EstadoRecurso<T>;
}

/**
 * Carrega um recurso e expõe o estado da tela. `carregar` deve ser estável (useCallback)
 * ou depender só das `dependencias` informadas. Enquanto o resultado da chave atual
 * (tentativa + dependências) não chega, o estado é "carregando".
 */
export function useRecurso<T>(
  carregar: (sinal: AbortSignal) => Promise<T>,
  opcoes: OpcoesRecurso<T> = {},
  dependencias: readonly unknown[] = [],
) {
  const [tentativa, setTentativa] = useState(0);
  const [resultado, setResultado] = useState<Resultado<T> | null>(null);
  const { vazio = vazioPadrao } = opcoes;
  const chave = [tentativa, ...dependencias];

  useEffect(() => {
    const controle = new AbortController();
    const chaveDoPedido = [tentativa, ...dependencias];
    carregar(controle.signal).then(
      (dados) => {
        if (controle.signal.aborted) return;
        const estado: EstadoRecurso<T> = vazio(dados)
          ? { tipo: "vazio" }
          : { tipo: "sucesso", dados };
        setResultado({ chave: chaveDoPedido, estado });
      },
      (erro: unknown) => {
        if (!controle.signal.aborted) {
          setResultado({ chave: chaveDoPedido, estado: estadoDoErro<T>(erro) });
        }
      },
    );
    return () => controle.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o chamador controla as dependências
  }, [tentativa, ...dependencias]);

  const recarregar = useCallback(() => setTentativa((n) => n + 1), []);
  const estado: EstadoRecurso<T> =
    resultado && mesmasDependencias(resultado.chave, chave)
      ? resultado.estado
      : { tipo: "carregando" };
  return { estado, recarregar };
}
