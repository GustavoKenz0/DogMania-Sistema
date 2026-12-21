import { Link } from "react-router-dom";
import { formatarPreco } from "./destaques";
import type { ProdutoDestaque } from "./homeApi";

interface Props {
  produto: ProdutoDestaque;
}

/**
 * Cartão de um destaque (F01): nome, imagem, categoria, preço e selo (RN-27). O cartão inteiro é clicável;
 * a imagem é decorativa porque o nome do produto já é o texto do link.
 */
export function CartaoDestaque({ produto }: Props) {
  return (
    <article className="cartao-destaque">
      {produto.imagem_url ? (
        <img
          className="cartao-destaque__imagem"
          src={produto.imagem_url}
          alt="" /* o nome já está no link logo abaixo; evita leitura repetida (S10) */
          loading="lazy"
          decoding="async"
          width={400}
          height={400}
        />
      ) : (
        // A loja guardou uma imagem inválida (ADR-008): o produto continua à venda, sem foto.
        <div className="cartao-destaque__imagem cartao-destaque__imagem--falha" aria-hidden="true">
          Imagem indisponível
        </div>
      )}
      <div className="cartao-destaque__corpo">
        {produto.selo ? <p className="cartao-destaque__selo">{produto.selo}</p> : null}
        <p className="cartao-destaque__categoria">{produto.categoria.nome}</p>
        <h3 className="cartao-destaque__nome">
          <Link to={`/produto/${encodeURIComponent(produto.id)}`} className="cartao-destaque__link">
            {produto.nome}
          </Link>
        </h3>
        <p className="cartao-destaque__preco">{formatarPreco(produto.preco)}</p>
      </div>
    </article>
  );
}
