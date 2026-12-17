import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ErroApi } from "../api/cliente";
import { obterSessao, sair as sairNaApi } from "./sessaoApi";
import type { SessaoAdmin } from "./sessaoApi";

/** Estados da sessão no painel (F07 + F17): falha ao conferir não vira "sem sessão". */
export type EstadoSessao =
  | { tipo: "verificando" }
  | { tipo: "anonimo"; aviso?: string }
  | { tipo: "indisponivel" }
  | { tipo: "autenticado"; sessao: SessaoAdmin };

export const AVISO_EXPIROU = "Sua sessão expirou. Entre de novo.";

/** Folga depois do vencimento informado pelo servidor antes de conferir de novo. */
const FOLGA_MS = 1000;
/** Nova conferência depois de falha passageira (rede, 5xx): 2 s, 4 s, 8 s… até 60 s. */
const ESPERA_INICIAL_MS = 2000;
const ESPERA_MAXIMA_MS = 60_000;

export function useEstadoSessao() {
  const [estado, setEstado] = useState<EstadoSessao>({ tipo: "verificando" });
  const pedidoAtual = useRef<AbortController | null>(null);

  const verificar = useCallback((aviso?: string) => {
    pedidoAtual.current?.abort();
    const controle = new AbortController();
    pedidoAtual.current = controle;
    obterSessao(controle.signal).then(
      (sessao) => {
        if (!controle.signal.aborted) setEstado({ tipo: "autenticado", sessao });
      },
      (erro: unknown) => {
        if (controle.signal.aborted) return;
        if (erro instanceof ErroApi && erro.tipo === "nao_autenticado") {
          setEstado({ tipo: "anonimo", aviso });
        } else {
          setEstado({ tipo: "indisponivel" });
        }
      },
    );
  }, []);

  useEffect(() => {
    verificar();
    return () => pedidoAtual.current?.abort();
  }, [verificar]);

  // RN-44: quando o prazo informado passa, confere no servidor; só 401 (vencida) leva ao login.
  // Falha passageira não troca a tela (um formulário aberto seria perdido): o painel segue e a
  // conferência é repetida com espera crescente. Toda chamada admin com 401 também desloga.
  const expiraEm = estado.tipo === "autenticado" ? estado.sessao.expira_em : null;
  useEffect(() => {
    if (!expiraEm) return;
    const controle = new AbortController();
    let relogio: number | undefined;
    let tentativa = 0;
    const conferir = () => {
      obterSessao(controle.signal).then(
        (sessao) => {
          if (!controle.signal.aborted) setEstado({ tipo: "autenticado", sessao });
        },
        (erro: unknown) => {
          if (controle.signal.aborted) return;
          if (erro instanceof ErroApi && erro.tipo === "nao_autenticado") {
            setEstado({ tipo: "anonimo", aviso: AVISO_EXPIROU });
            return;
          }
          const espera = Math.min(ESPERA_MAXIMA_MS, ESPERA_INICIAL_MS * 2 ** tentativa);
          tentativa += 1;
          relogio = window.setTimeout(conferir, espera);
        },
      );
    };
    relogio = window.setTimeout(conferir, Math.max(0, Date.parse(expiraEm) - Date.now()) + FOLGA_MS);
    return () => {
      window.clearTimeout(relogio);
      controle.abort();
    };
  }, [expiraEm]);

  const tentarDeNovo = useCallback(() => {
    setEstado({ tipo: "verificando" });
    verificar();
  }, [verificar]);

  const entrou = useCallback((sessao: SessaoAdmin) => {
    setEstado({ tipo: "autenticado", sessao });
  }, []);

  /** Qualquer chamada admin que receba 401 chama isto: o painel some e volta o login. */
  const perdeuAcesso = useCallback(() => {
    setEstado({ tipo: "anonimo", aviso: AVISO_EXPIROU });
  }, []);

  const sair = useCallback(async (csrf: string) => {
    try {
      await sairNaApi(csrf);
    } catch (erro) {
      // Já sem sessão no servidor: o resultado é o mesmo de ter saído.
      if (!(erro instanceof ErroApi && erro.tipo === "nao_autenticado")) throw erro;
    }
    setEstado({ tipo: "anonimo" });
  }, []);

  return { estado, tentarDeNovo, entrou, perdeuAcesso, sair };
}

interface ValorContexto {
  sessao: SessaoAdmin;
  /** Para as telas do Lote 2: trate todo `ErroApi` com tipo "nao_autenticado" por aqui. */
  perdeuAcesso: () => void;
}

const Contexto = createContext<ValorContexto | null>(null);

export function ProvedorSessao({ valor, children }: { valor: ValorContexto; children: ReactNode }) {
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** Sessão confirmada da área protegida (CSRF incluso para as escritas). */
export function useSessaoAdmin(): ValorContexto {
  const valor = useContext(Contexto);
  if (!valor) throw new Error("useSessaoAdmin fora da área protegida do painel");
  return valor;
}
