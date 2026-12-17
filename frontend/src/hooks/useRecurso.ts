import { useCallback, useEffect, useState } from "react";
import { ErroApi } from "../api/cliente";

/**
 * Estados obrigatórios de toda tela (F17): erro nunca vira vazio nem sucesso confirmado.
 * `desatualizado` marca dados de uma leitura anterior cuja releitura falhou: a tela os
 * mantém, mas avisa que podem estar desatualizados e oferece nova tentativa.
 */
export type EstadoRecurso<T> =
  | { tipo: "carregando" }
  | { tipo: "sucesso"; dados: T; desatualizado?: FalhaAoAtualizar }
  | { tipo: "vazio" }
  | { tipo: "falha"; mensagem: string }
  | { tipo: "indisponivel" };

/** Por que a releitura falhou: erro comum ou serviço fora do ar (503 ou rede). */
export type FalhaAoAtualizar = "falha" | "indisponivel";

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

interface Pedido {
  tentativa: number;
  /** Releitura dos mesmos dados: o resultado anterior fica na tela até a resposta chegar. */
  manterDados: boolean;
}

/**
 * Carrega um recurso e expõe o estado da tela. `carregar` deve ser estável (useCallback)
 * ou depender só das `dependencias` informadas. Enquanto o resultado da chave atual
 * (tentativa + dependências) não chega, o estado é "carregando".
 *
 * - `recarregar`: nova tentativa visível (volta a "carregando"), ex.: "Tentar novamente".
 * - `atualizar`: relê os mesmos dados mantendo o resultado atual na tela (S7, RF-COM-04).
 *   A resposta bem-sucedida substitui o estado. Uma falha mantém os dados com
 *   `desatualizado` (nunca como confirmados); sem dados anteriores, vira "falha" ou
 *   "indisponivel". Dependências novas voltam a "carregando" e nunca herdam dados antigos.
 * - Cada pedido é cancelado quando a chave muda ou a tela sai; resposta de pedido
 *   cancelado é ignorada, então uma resposta antiga nunca sobrescreve a mais nova.
 * - `pendente`: o resultado da chave atual ainda não chegou.
 */
export function useRecurso<T>(
  carregar: (sinal: AbortSignal) => Promise<T>,
  opcoes: OpcoesRecurso<T> = {},
  dependencias: readonly unknown[] = [],
) {
  const [pedido, setPedido] = useState<Pedido>({ tentativa: 0, manterDados: false });
  const [resultado, setResultado] = useState<Resultado<T> | null>(null);
  const { vazio = vazioPadrao } = opcoes;
  const { tentativa } = pedido;
  const chave = [tentativa, ...dependencias];

  useEffect(() => {
    const controle = new AbortController();
    const chaveDoPedido = [tentativa, ...dependencias];
    const { manterDados } = pedido;
    carregar(controle.signal).then(
      (dados) => {
        if (controle.signal.aborted) return;
        const estado: EstadoRecurso<T> = vazio(dados)
          ? { tipo: "vazio" }
          : { tipo: "sucesso", dados };
        setResultado({ chave: chaveDoPedido, estado });
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        const falha = estadoDoErro<T>(erro);
        setResultado((anterior) => {
          // Releitura dos mesmos parâmetros que falhou: mantém os dados já exibidos, marcados.
          const manter =
            manterDados &&
            anterior?.estado.tipo === "sucesso" &&
            mesmasDependencias(anterior.chave.slice(1), chaveDoPedido.slice(1));
          if (manter && anterior.estado.tipo === "sucesso") {
            const desatualizado: FalhaAoAtualizar =
              falha.tipo === "indisponivel" ? "indisponivel" : "falha";
            return {
              chave: chaveDoPedido,
              estado: { tipo: "sucesso", dados: anterior.estado.dados, desatualizado },
            };
          }
          return { chave: chaveDoPedido, estado: falha };
        });
      },
    );
    return () => controle.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o chamador controla as dependências
  }, [tentativa, ...dependencias]);

  const recarregar = useCallback(
    () => setPedido((p) => ({ tentativa: p.tentativa + 1, manterDados: false })),
    [],
  );
  const atualizar = useCallback(
    () => setPedido((p) => ({ tentativa: p.tentativa + 1, manterDados: true })),
    [],
  );
  const pronto = resultado !== null && mesmasDependencias(resultado.chave, chave);
  const mantido =
    !pronto &&
    pedido.manterDados &&
    resultado !== null &&
    mesmasDependencias(resultado.chave.slice(1), dependencias);
  const estado: EstadoRecurso<T> =
    resultado && (pronto || mantido) ? resultado.estado : { tipo: "carregando" };
  return { estado, recarregar, atualizar, pendente: !pronto };
}
