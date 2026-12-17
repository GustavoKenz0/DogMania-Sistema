/** Componentes de estado da tela (F17) — product-design: anunciados por leitor de tela. */
import type { ReactNode } from "react";
import "./estados.css";

interface PropsCarregando {
  rotulo?: string;
}

export function Carregando({ rotulo = "Carregando…" }: PropsCarregando) {
  return (
    <div className="estado estado--carregando" role="status" aria-live="polite" aria-busy="true">
      <span className="estado__indicador" aria-hidden="true" />
      <span>{rotulo}</span>
    </div>
  );
}

interface PropsVazio {
  titulo: string;
  descricao?: string;
}

export function Vazio({ titulo, descricao }: PropsVazio) {
  return (
    <div className="estado estado--vazio" role="status" aria-live="polite">
      <p className="estado__titulo">{titulo}</p>
      {descricao ? <p className="estado__descricao">{descricao}</p> : null}
    </div>
  );
}

interface PropsFalha {
  mensagem?: string;
  onTentarNovamente: () => void;
  /** Ação extra ao lado da nova tentativa, como o contato com a loja (RF-CLI-01, RF-CLI-09). */
  acoes?: ReactNode;
}

export function Falha({
  mensagem = "Não foi possível carregar. Tente novamente.",
  onTentarNovamente,
  acoes,
}: PropsFalha) {
  return (
    <div className="estado estado--falha" role="alert">
      <p className="estado__titulo">{mensagem}</p>
      <div className="estado__acoes">
        <button type="button" className="botao" onClick={onTentarNovamente}>
          Tentar novamente
        </button>
        {acoes}
      </div>
    </div>
  );
}

interface PropsIndisponivel {
  onTentarNovamente: () => void;
  acoes?: ReactNode;
  /**
   * Título próprio (ex.: painel administrativo). Sem ele, vale o texto do site público. Com ele,
   * a descrição padrão (que cita o WhatsApp) não aparece: use `descricao` se precisar.
   */
  mensagem?: string;
  descricao?: string;
}

export function Indisponivel({ onTentarNovamente, acoes, mensagem, descricao }: PropsIndisponivel) {
  const textoDescricao = mensagem
    ? descricao
    : (descricao ?? "Tente de novo em um minuto. Se preferir, fale com a loja pelo WhatsApp.");
  return (
    <div className="estado estado--indisponivel" role="alert">
      <p className="estado__titulo">{mensagem ?? "O site está fora do ar por alguns instantes."}</p>
      {textoDescricao ? <p className="estado__descricao">{textoDescricao}</p> : null}
      <div className="estado__acoes">
        <button type="button" className="botao" onClick={onTentarNovamente}>
          Tentar novamente
        </button>
        {acoes}
      </div>
    </div>
  );
}

interface PropsDesatualizado {
  mensagem?: string;
  onTentarNovamente: () => void;
  acoes?: ReactNode;
}

export const MENSAGEM_DESATUALIZADO =
  "Não foi possível atualizar agora. Os dados abaixo podem estar desatualizados.";

/**
 * Releitura que falhou com dados já na tela (S7, RF-COM-04): os dados ficam, mas o aviso diz
 * que podem estar desatualizados e oferece nova tentativa. Nunca parece confirmação.
 */
export function Desatualizado({
  mensagem = MENSAGEM_DESATUALIZADO,
  onTentarNovamente,
  acoes,
}: PropsDesatualizado) {
  return (
    <div className="aviso estado__desatualizado" role="alert">
      <p className="estado__titulo">{mensagem}</p>
      <div className="estado__acoes">
        <button type="button" className="botao" onClick={onTentarNovamente}>
          Tentar novamente
        </button>
        {acoes}
      </div>
    </div>
  );
}
