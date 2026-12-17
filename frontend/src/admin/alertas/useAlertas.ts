import { useCallback, useEffect, useRef, useState } from "react";
import { ErroApi } from "../../api/cliente";
import { ESTADOS, obterAlertas, rebaixarSeVelho } from "./alertasApi";
import type { PainelLido } from "./alertasApi";

export type EstadoAlertas =
  | { tipo: "carregando" }
  | { tipo: "falha" }
  | { tipo: "indisponivel" }
  | {
      tipo: "pronto";
      painel: PainelLido;
      /** Quando o painel recebeu esta resposta (relógio do aparelho). */
      consultadoEm: Date;
      /** A última atualização falhou: os dados mostrados podem estar velhos. */
      falhouAtualizar: boolean;
      /**
       * Texto da região fixa de anúncio (leitor de tela): mudança de estado, falha de
       * atualização e retomada. Repetir o mesmo texto não anuncia de novo.
       */
      anuncio: string;
    };

export const ANUNCIO_FALHA_ATUALIZACAO =
  "Não foi possível atualizar agora. As informações podem estar desatualizadas.";
export const ANUNCIO_RETOMADA = "Alertas atualizados de novo.";

function juntar(...partes: (string | false)[]): string {
  return partes.filter(Boolean).join(" ");
}

function comPainel(anterior: EstadoAlertas, painel: PainelLido): EstadoAlertas {
  const tinhaDados = anterior.tipo === "pronto";
  const mudou = tinhaDados && anterior.painel.estado !== painel.estado;
  const retomou =
    (tinhaDados && anterior.falhouAtualizar) ||
    anterior.tipo === "falha" ||
    anterior.tipo === "indisponivel";
  const novoAnuncio = juntar(
    retomou && ANUNCIO_RETOMADA,
    mudou && `A situação mudou: ${ESTADOS[painel.estado].titulo}`,
  );
  return {
    tipo: "pronto",
    painel,
    consultadoEm: new Date(),
    falhouAtualizar: false,
    anuncio: novoAnuncio || (tinhaDados ? anterior.anuncio : ""),
  };
}

function comErro(anterior: EstadoAlertas, erro: unknown): EstadoAlertas {
  // Com dados na tela, a falha vira aviso, e nada passa a parecer "normal" ou "recuperado".
  // Se os dados envelhecem além de 5 minutos, "normal" vira "desconhecido".
  if (anterior.tipo === "pronto") {
    const painel = rebaixarSeVelho(anterior.painel, new Date());
    const mudou = painel.estado !== anterior.painel.estado;
    return {
      ...anterior,
      painel,
      falhouAtualizar: true,
      anuncio: juntar(
        ANUNCIO_FALHA_ATUALIZACAO,
        mudou && `A situação mudou: ${ESTADOS[painel.estado].titulo}`,
      ),
    };
  }
  if (erro instanceof ErroApi && erro.tipo === "indisponivel") return { tipo: "indisponivel" };
  return { tipo: "falha" };
}

/** Reavalia a idade dos dados sem depender de resposta: "normal" velho vira "desconhecido". */
function envelhecer(anterior: EstadoAlertas): EstadoAlertas {
  if (anterior.tipo !== "pronto") return anterior;
  const painel = rebaixarSeVelho(anterior.painel, new Date());
  if (painel.estado === anterior.painel.estado) return anterior;
  return { ...anterior, painel, anuncio: `A situação mudou: ${ESTADOS[painel.estado].titulo}` };
}

/**
 * Consulta os alertas e repete a cada `intervaloMs` sem voltar ao "carregando" (F15).
 * Pausa com a aba oculta e consulta ao voltar; 401 chama `perdeuAcesso` e para tudo (RN-44).
 */
export function useAlertas(intervaloMs: number, perdeuAcesso: () => void) {
  const [estado, setEstado] = useState<EstadoAlertas>({ tipo: "carregando" });
  const consultarRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    let parado = false;
    let relogio: number | undefined;
    let pedido: AbortController | null = null;

    const agendar = () => {
      window.clearTimeout(relogio);
      if (parado || document.hidden) return;
      relogio = window.setTimeout(consultar, intervaloMs);
    };

    function consultar() {
      if (parado) return;
      window.clearTimeout(relogio);
      pedido?.abort();
      const atual = new AbortController();
      pedido = atual;
      obterAlertas(atual.signal).then(
        (painel) => {
          if (atual.signal.aborted) return;
          setEstado((anterior) => comPainel(anterior, painel));
          agendar();
        },
        (erro: unknown) => {
          if (atual.signal.aborted) return;
          if (erro instanceof ErroApi && erro.tipo === "nao_autenticado") {
            parado = true;
            window.clearTimeout(relogio);
            perdeuAcesso();
            return;
          }
          setEstado((anterior) => comErro(anterior, erro));
          agendar();
        },
      );
    }

    const aoMudarVisibilidade = () => {
      if (document.hidden) window.clearTimeout(relogio);
      else consultar();
    };

    // Relógio próprio da idade dos dados: uma consulta pendurada não pode manter "normal"
    // na tela além de 5 minutos (US-F15). Não pede nada ao servidor.
    const idade = window.setInterval(() => setEstado(envelhecer), intervaloMs);

    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    consultarRef.current = consultar;
    consultar();
    return () => {
      parado = true;
      window.clearTimeout(relogio);
      window.clearInterval(idade);
      pedido?.abort();
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
      consultarRef.current = null;
    };
  }, [intervaloMs, perdeuAcesso]);

  const atualizarAgora = useCallback(() => consultarRef.current?.(), []);
  const tentarDeNovo = useCallback(() => {
    setEstado({ tipo: "carregando" });
    consultarRef.current?.();
  }, []);

  return { estado, atualizarAgora, tentarDeNovo };
}
