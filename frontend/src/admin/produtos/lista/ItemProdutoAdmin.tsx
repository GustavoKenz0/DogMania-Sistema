import { useId, useRef } from "react";
import { Link } from "react-router-dom";
import { formatarPreco } from "../../../catalogo/formatos";
import { ConfirmarExclusaoProduto } from "./ConfirmarExclusaoProduto";
import { ROTULO_DISPONIBILIDADE, classificacaoDoProduto, enderecoEdicao } from "./produtosAdminApi";
import type { ProdutoAdmin } from "./produtosAdminApi";

/** O que está acontecendo com este item. */
export type SituacaoItem = "livre" | "travado" | "salvando" | "excluindo";

interface Props {
  produto: ProdutoAdmin;
  /** "travado": outra escrita da lista está pendente (uma escrita por vez). */
  situacao: SituacaoItem;
  confirmandoExclusao: boolean;
  aoTrocarDisponibilidade: () => void;
  aoPedirExclusao: () => void;
  aoCancelarExclusao: () => void;
  aoConfirmarExclusao: () => void;
}

/** Um produto da lista do painel (RF-ADM-04): estado em texto, não só em cor. */
export function ItemProdutoAdmin({
  produto,
  situacao,
  confirmandoExclusao,
  aoTrocarDisponibilidade,
  aoPedirExclusao,
  aoCancelarExclusao,
  aoConfirmarExclusao,
}: Props) {
  const idNome = useId();
  const botaoExcluir = useRef<HTMLButtonElement>(null);
  const aVenda = produto.disponibilidade === "a_venda";
  const salvando = situacao === "salvando";
  const bloqueado = situacao !== "livre";
  // Chave (switch) de estoque (ADR-007): ligada = À venda. O estado vai em aria-checked e também
  // em texto ao lado ("À venda" / "Sem estoque"), não só na cor (WCAG 1.4.1).
  const textoTroca = salvando ? "Salvando…" : "Em estoque";
  // O nome acessível começa pelo texto visível (WCAG 2.5.3), também durante o envio.
  const nomeTroca = salvando ? `Salvando… ${produto.nome}` : `Em estoque: ${produto.nome}`;
  const edicao = enderecoEdicao(produto.id);

  function cancelar() {
    aoCancelarExclusao();
    botaoExcluir.current?.focus();
  }

  return (
    <li className="lista-produtos__item" aria-labelledby={idNome}>
      <div className="lista-produtos__resumo">
        {produto.imagem_url ? (
          <img
            className="lista-produtos__imagem"
            src={produto.imagem_url}
            alt=""
            width={72}
            height={72}
            loading="lazy"
            decoding="async"
          />
        ) : (
          // Imagem guardada inválida (ADR-008): o admin precisa saber que falta corrigir.
          <p className="lista-produtos__imagem lista-produtos__imagem--falha">Sem foto</p>
        )}
        <div className="lista-produtos__dados">
          <h3 id={idNome} className="lista-produtos__nome">
            {produto.nome}
          </h3>
          <p className="lista-produtos__classificacao">{classificacaoDoProduto(produto)}</p>
          <p className="lista-produtos__linha">
            <span className="lista-produtos__preco">{formatarPreco(produto.preco)}</span>
            <span
              className={`lista-produtos__estado lista-produtos__estado--${produto.disponibilidade}`}
            >
              {ROTULO_DISPONIBILIDADE[produto.disponibilidade]}
            </span>
            {produto.selo ? <span className="lista-produtos__selo">{produto.selo}</span> : null}
          </p>
        </div>
      </div>
      <div className="lista-produtos__botoes">
        {edicao ? (
          <Link to={edicao} className="botao botao--secundario" aria-label={`Editar ${produto.nome}`}>
            Editar
          </Link>
        ) : null}
        <button
          type="button"
          role="switch"
          aria-checked={aVenda}
          className="chave-estoque"
          aria-label={nomeTroca}
          onClick={aoTrocarDisponibilidade}
          disabled={bloqueado}
        >
          <span className="chave-estoque__trilho" aria-hidden="true">
            <span className="chave-estoque__bolinha" />
          </span>
          <span className="chave-estoque__texto">{textoTroca}</span>
        </button>
        <button
          ref={botaoExcluir}
          type="button"
          className="botao botao--secundario lista-produtos__excluir"
          aria-label={`Excluir ${produto.nome}`}
          onClick={aoPedirExclusao}
          disabled={bloqueado}
        >
          Excluir
        </button>
      </div>
      {confirmandoExclusao ? (
        <ConfirmarExclusaoProduto
          produto={produto}
          enviando={situacao === "excluindo"}
          aoCancelar={cancelar}
          aoConfirmar={aoConfirmarExclusao}
        />
      ) : null}
    </li>
  );
}
