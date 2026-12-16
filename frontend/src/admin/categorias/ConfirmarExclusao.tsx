import { useEffect, useId, useRef, useState } from "react";
import { textoQuantidade } from "./categoriasApi";

interface Props {
  tipo: "categoria" | "subcategoria";
  nome: string;
  quantidadeProdutos: number;
  /** Quantas ligações (RN-12) a exclusão desfaz. */
  ligacoes?: number;
  /** Só para categoria: quantas subcategorias são excluídas junto. */
  subcategorias?: number;
  /** Devolve a mensagem de erro do servidor, ou null quando deu certo. */
  aoConfirmar: () => Promise<string | null>;
  aoCancelar: () => void;
}

/**
 * Confirmação antes de excluir (RN-10). Com produtos vinculados, só informa quantos e pede
 * que sejam movidos: não há botão de excluir. O servidor confere de novo (409).
 */
export function ConfirmarExclusao({
  tipo,
  nome,
  quantidadeProdutos,
  ligacoes = 0,
  subcategorias = 0,
  aoConfirmar,
  aoCancelar,
}: Props) {
  const idTitulo = useId();
  const idTexto = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    titulo.current?.focus();
  }, []);

  async function confirmar() {
    setEnviando(true);
    setErro(null);
    const falha = await aoConfirmar();
    setEnviando(false);
    setErro(falha);
  }

  const bloqueada = quantidadeProdutos > 0;
  const destino = tipo === "categoria" ? "outra categoria" : "outra subcategoria";
  return (
    <div
      className="categorias__confirmacao"
      role="alertdialog"
      aria-labelledby={idTitulo}
      aria-describedby={idTexto}
    >
      <h3 id={idTitulo} ref={titulo} tabIndex={-1}>
        Excluir a {tipo} {nome}
      </h3>
      <div id={idTexto}>
        {bloqueada ? (
          <p>
            {tipo === "categoria" ? "A categoria" : "A subcategoria"} <strong>{nome}</strong> tem{" "}
            {textoQuantidade(quantidadeProdutos)}. Mova os produtos para {destino} antes de excluir.
          </p>
        ) : (
          <>
            <p>A exclusão não pode ser desfeita.</p>
            {subcategorias > 0 ? (
              <p>
                {subcategorias === 1
                  ? "1 subcategoria será excluída junto"
                  : `${subcategorias} subcategorias serão excluídas junto`}
                .
              </p>
            ) : null}
            {ligacoes > 0 ? (
              <p>
                {ligacoes === 1
                  ? "1 ligação será desfeita"
                  : `${ligacoes} ligações serão desfeitas`}
                ; os produtos continuam cadastrados.
              </p>
            ) : null}
          </>
        )}
      </div>
      {erro ? (
        <p className="mensagem-erro" role="alert">
          {erro}
        </p>
      ) : null}
      <div className="categorias__botoes">
        {bloqueada ? null : (
          <button
            type="button"
            className="botao botao--perigo"
            onClick={confirmar}
            disabled={enviando}
          >
            {enviando ? "Excluindo…" : "Confirmar exclusão"}
          </button>
        )}
        <button
          type="button"
          className="botao botao--secundario"
          onClick={aoCancelar}
          disabled={enviando}
        >
          {bloqueada ? "Fechar" : "Cancelar"}
        </button>
      </div>
    </div>
  );
}
