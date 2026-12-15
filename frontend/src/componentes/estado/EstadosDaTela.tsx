/** Componentes de estado da tela (F17) — product-design: anunciados por leitor de tela. */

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
}

export function Falha({
  mensagem = "Não foi possível carregar. Tente novamente.",
  onTentarNovamente,
}: PropsFalha) {
  return (
    <div className="estado estado--falha" role="alert">
      <p className="estado__titulo">{mensagem}</p>
      <button type="button" className="botao" onClick={onTentarNovamente}>
        Tentar novamente
      </button>
    </div>
  );
}

interface PropsIndisponivel {
  onTentarNovamente: () => void;
}

export function Indisponivel({ onTentarNovamente }: PropsIndisponivel) {
  return (
    <div className="estado estado--indisponivel" role="alert">
      <p className="estado__titulo">O site está fora do ar por alguns instantes.</p>
      <p className="estado__descricao">
        Tente de novo em um minuto. Se preferir, fale com a loja pelo WhatsApp.
      </p>
      <button type="button" className="botao" onClick={onTentarNovamente}>
        Tentar novamente
      </button>
    </div>
  );
}
