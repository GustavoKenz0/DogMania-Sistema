import { useEffect, useId, useRef } from "react";

interface Props {
  aoDescartar: () => void;
  aoContinuar: () => void;
}

/**
 * Confirmação antes de sair com alterações não salvas (RN-16: cancelar descarta só o que não
 * foi salvo). O foco vai para "Continuar editando", a opção que não perde nada; Esc também.
 */
export function ConfirmarSaida({ aoDescartar, aoContinuar }: Props) {
  const idTitulo = useId();
  const idTexto = useId();
  const continuar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    continuar.current?.focus();
  }, []);

  return (
    <div
      className="produto-form__confirmacao"
      role="alertdialog"
      aria-labelledby={idTitulo}
      aria-describedby={idTexto}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          aoContinuar();
        }
      }}
    >
      <h2 id={idTitulo}>Descartar as alterações?</h2>
      <p id={idTexto}>O que você mudou neste formulário ainda não foi salvo e será perdido.</p>
      <div className="produto-form__botoes">
        <button type="button" className="botao" onClick={aoDescartar}>
          Descartar e sair
        </button>
        <button type="button" className="botao botao--secundario" ref={continuar} onClick={aoContinuar}>
          Continuar editando
        </button>
      </div>
    </div>
  );
}
