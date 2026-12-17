import { useEffect, useId, useRef } from "react";
import type { KeyboardEvent } from "react";
import { formatarPreco } from "../../../catalogo/formatos";
import { ROTULO_DISPONIBILIDADE, classificacaoDoProduto } from "./produtosAdminApi";
import type { ProdutoAdmin } from "./produtosAdminApi";

interface Props {
  produto: ProdutoAdmin;
  /** A exclusão está esperando o servidor. */
  enviando: boolean;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}

/**
 * Confirmação da exclusão definitiva (RN-17), aberta dentro do item (não é modal: `role="group"`).
 * Identifica o produto e lembra que Sem estoque tira do site sem apagar. O foco vai para o
 * título; Esc e Cancelar não enviam nada (Esc é ignorado durante o envio). O resultado,
 * sucesso ou erro, aparece na mensagem da lista.
 */
export function ConfirmarExclusaoProduto({ produto, enviando, aoConfirmar, aoCancelar }: Props) {
  const idTitulo = useId();
  const idTexto = useId();
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    titulo.current?.focus();
  }, []);

  function teclado(evento: KeyboardEvent) {
    if (evento.key !== "Escape") return;
    evento.stopPropagation();
    if (!enviando) aoCancelar();
  }

  const semEstoque = produto.disponibilidade === "sem_estoque";
  return (
    <div
      className="lista-produtos__confirmacao"
      role="group"
      aria-labelledby={idTitulo}
      aria-describedby={idTexto}
      onKeyDown={teclado}
    >
      <h4 id={idTitulo} ref={titulo} tabIndex={-1}>
        Excluir o produto {produto.nome}
      </h4>
      <dl className="lista-produtos__identificacao">
        <div>
          <dt>Categoria</dt>
          <dd>{classificacaoDoProduto(produto)}</dd>
        </div>
        <div>
          <dt>Preço</dt>
          <dd>{formatarPreco(produto.preco)}</dd>
        </div>
        <div>
          <dt>Estado</dt>
          <dd>{ROTULO_DISPONIBILIDADE[produto.disponibilidade]}</dd>
        </div>
      </dl>
      <div id={idTexto}>
        <p>
          <strong>A exclusão é definitiva: não há lixeira nem restauração.</strong>
        </p>
        <p>
          {semEstoque
            ? "Este produto já está Sem estoque: fora do site, mas ainda no cadastro. Excluir apaga o cadastro."
            : "Para só tirar do site sem apagar, desligue a chave “Em estoque”."}
        </p>
      </div>
      <div className="lista-produtos__botoes">
        <button
          type="button"
          className="botao lista-produtos__perigo"
          onClick={aoConfirmar}
          disabled={enviando}
        >
          {enviando ? "Excluindo…" : "Excluir definitivamente"}
        </button>
        <button
          type="button"
          className="botao botao--secundario"
          onClick={aoCancelar}
          disabled={enviando}
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
