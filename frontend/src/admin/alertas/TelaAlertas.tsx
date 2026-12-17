import { useCallback, useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Carregando, Falha, Indisponivel } from "../../componentes/estado/EstadosDaTela";
import { PAINEL_INDISPONIVEL, formatarDataHora } from "../historico/historicoApi";
import { useSessaoAdmin } from "../ContextoSessao";
import {
  ESTADOS,
  INTERVALO_ATUALIZACAO_MS,
  ROTULO_COMPONENTE,
  ROTULO_EVENTO,
} from "./alertasApi";
import type { EstadoMonitoramento, EventoAlerta, PainelAlertas, TipoEventoAlerta } from "./alertasApi";
import { useAlertas } from "./useAlertas";
import "./alertas.css";

const FORMATO_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

interface Props {
  /** Só os testes mudam; na tela vale o intervalo do monitor (1 minuto). */
  intervaloMs?: number;
}

/**
 * Alertas operacionais (F15 · RN-40 · RF-OPS-01): situação atual, última verificação e eventos
 * de falha e recuperação. Atualiza sozinha, sem piscar e sem mexer no foco.
 */
export function TelaAlertas({ intervaloMs = INTERVALO_ATUALIZACAO_MS }: Props) {
  const { perdeuAcesso } = useSessaoAdmin();
  const { estado, atualizarAgora, tentarDeNovo: reconsultar } = useAlertas(intervaloMs, perdeuAcesso);
  const refTitulo = useRef<HTMLHeadingElement>(null);
  const tipoAnterior = useRef(estado.tipo);

  // "Tentar novamente" some com a falha: o foco vai para o título da página.
  const tentarDeNovo = useCallback(() => {
    reconsultar();
    refTitulo.current?.focus();
  }, [reconsultar]);

  // Saída da falha inicial pela consulta periódica: o botão de nova tentativa some; se o foco
  // ficou sem dono, vai para o título. Atualizações comuns nunca mexem no foco.
  useEffect(() => {
    const antes = tipoAnterior.current;
    tipoAnterior.current = estado.tipo;
    const saiuDaFalha = antes === "falha" || antes === "indisponivel";
    const focoPerdido = !document.activeElement || document.activeElement === document.body;
    if (saiuDaFalha && estado.tipo === "pronto" && focoPerdido) refTitulo.current?.focus();
  }, [estado.tipo]);

  useEffect(() => {
    document.title = "Alertas — Painel Dogmania";
  }, []);

  return (
    <section className="alertas" aria-labelledby="titulo-alertas">
      <div className="painel__topo">
        <h1 id="titulo-alertas" ref={refTitulo} tabIndex={-1}>
          Alertas
        </h1>
        <Link to="/dogmania-painel" className="botao botao--secundario">
          Voltar ao painel
        </Link>
      </div>
      <p className="alertas__explicacao">
        Situação do site, do banco de dados e da cópia de segurança. Esta tela se atualiza sozinha
        a cada minuto enquanto estiver aberta.
      </p>
      {estado.tipo === "carregando" ? <Carregando rotulo="Consultando os alertas…" /> : null}
      {estado.tipo === "falha" ? <Falha onTentarNovamente={tentarDeNovo} /> : null}
      {estado.tipo === "indisponivel" ? (
        <Indisponivel
          onTentarNovamente={tentarDeNovo}
          mensagem={PAINEL_INDISPONIVEL.mensagem}
          descricao={PAINEL_INDISPONIVEL.descricao}
        />
      ) : null}
      {estado.tipo === "pronto" ? (
        <>
          <CartaoSituacao
            painel={estado.painel}
            consultadoEm={estado.consultadoEm}
            aoAtualizar={atualizarAgora}
          />
          {estado.falhouAtualizar ? (
            // Visível aqui; o anúncio ao leitor de tela vai pela região fixa abaixo.
            <p className="aviso alertas__aviso-atualizacao">
              Não foi possível atualizar agora. As informações abaixo podem estar desatualizadas.
            </p>
          ) : null}
          <ListaEventos
            eventos={estado.painel.eventos}
            ilegiveis={estado.painel.eventosIlegiveis}
          />
        </>
      ) : null}
      {/* Fica sempre na página: assim o leitor de tela anuncia só quando o texto muda. */}
      <p className="alertas__oculto" role="status" data-testid="anuncio-estado">
        {estado.tipo === "pronto" ? estado.anuncio : ""}
      </p>
    </section>
  );
}

interface PropsSituacao {
  painel: PainelAlertas;
  consultadoEm: Date;
  aoAtualizar: () => void;
}

function CartaoSituacao({ painel, consultadoEm, aoAtualizar }: PropsSituacao) {
  const idTitulo = useId();
  const descricao = ESTADOS[painel.estado];
  return (
    <section
      className={`alertas__situacao alertas__situacao--${painel.estado}`}
      aria-labelledby={idTitulo}
      data-estado={painel.estado}
    >
      <h2 id={idTitulo} className="alertas__rotulo-secao">
        Situação atual
      </h2>
      <div className="alertas__situacao-corpo">
        <IconeEstado estado={painel.estado} />
        <div>
          <h3 className="alertas__situacao-titulo">{descricao.titulo}</h3>
          <p className="alertas__situacao-descricao">{descricao.descricao}</p>
          <p className="alertas__verificacao">
            Última verificação:{" "}
            {painel.verificado_em ? (
              <time dateTime={painel.verificado_em}>{formatarDataHora(painel.verificado_em)}</time>
            ) : (
              "ainda não houve"
            )}
          </p>
          <p className="alertas__consulta">
            Tela atualizada às {FORMATO_HORA.format(consultadoEm)}
          </p>
        </div>
      </div>
      <button type="button" className="botao botao--secundario" onClick={aoAtualizar}>
        Atualizar agora
      </button>
    </section>
  );
}

function ListaEventos({ eventos, ilegiveis }: { eventos: EventoAlerta[]; ilegiveis: number }) {
  const idTitulo = useId();
  return (
    <section className="alertas__eventos" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className="alertas__rotulo-secao">
        Eventos recentes
      </h2>
      {ilegiveis > 0 ? (
        <p className="aviso alertas__ilegiveis">
          {ilegiveis === 1
            ? "1 evento não pôde ser lido."
            : `${ilegiveis} eventos não puderam ser lidos.`}
        </p>
      ) : null}
      {eventos.length === 0 ? (
        <p className="alertas__sem-eventos">Nenhuma falha ou recuperação registrada.</p>
      ) : (
        <ol className="alertas__lista" aria-labelledby={idTitulo}>
          {eventos.map((evento) => (
            <li key={evento.id} className={`alertas__evento alertas__evento--${evento.tipo}`}>
              <IconeEvento tipo={evento.tipo} />
              <div>
                <p className="alertas__evento-titulo">
                  <strong>{ROTULO_EVENTO[evento.tipo]}</strong>
                  {" · "}
                  {ROTULO_COMPONENTE[evento.componente]}
                </p>
                <p className="alertas__evento-quando">
                  <time dateTime={evento.ocorrido_em}>{formatarDataHora(evento.ocorrido_em)}</time>
                </p>
                {evento.descricao ? (
                  <p className="alertas__evento-descricao">{evento.descricao}</p>
                ) : null}
                <p className="alertas__evento-email">
                  {evento.email_enviado ? "E-mail enviado ao responsável" : "E-mail não enviado"}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Formas diferentes por estado: o significado não depende só da cor (WCAG 1.4.1). */
function IconeEstado({ estado }: { estado: EstadoMonitoramento }) {
  return (
    <svg
      className="alertas__icone"
      viewBox="0 0 24 24"
      width="40"
      height="40"
      aria-hidden="true"
      focusable="false"
    >
      {DESENHOS[estado]}
    </svg>
  );
}

function IconeEvento({ tipo }: { tipo: TipoEventoAlerta }) {
  return (
    <svg
      className="alertas__icone alertas__icone--pequeno"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
    >
      {tipo === "falha" ? DESENHOS.falha : DESENHOS.normal}
    </svg>
  );
}

const TRACO = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const DESENHOS: Record<EstadoMonitoramento, ReactNode> = {
  // Círculo com visto.
  normal: (
    <g {...TRACO}>
      <circle cx="12" cy="12" r="10" />
      <path d="M7 12.5l3.2 3.2L17 9" />
    </g>
  ),
  // Triângulo com exclamação.
  falha: (
    <g {...TRACO}>
      <path d="M12 3L22 20H2z" />
      <path d="M12 10v4.5M12 17.5v.01" />
    </g>
  ),
  // Pausa.
  repouso: (
    <g {...TRACO}>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.5 8v8M14.5 8v8" />
    </g>
  ),
  // Interrogação.
  desconhecido: (
    <g {...TRACO}>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.01" />
    </g>
  ),
  // Engrenagem simplificada: falta configurar.
  nao_configurado: (
    <g {...TRACO}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
    </g>
  ),
  // Círculo cortado: sem resposta do monitor.
  indisponivel: (
    <g {...TRACO}>
      <circle cx="12" cy="12" r="10" />
      <path d="M5 5l14 14" />
    </g>
  ),
};
