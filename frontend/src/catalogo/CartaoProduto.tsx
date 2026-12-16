import { Link } from "react-router-dom";
import type { DadosLojaLinks } from "../componentes/navegacao/linksDaLoja";
import type { ProdutoResumo } from "./catalogoApi";
import { formatarPreco } from "./formatos";
import { ImagemProduto } from "./ImagemProduto";
import { linkConversa, mensagemDoCartao } from "./whatsapp";
import "./catalogo.css";

interface Props {
  produto: ProdutoResumo;
  /** Dados da loja para o WhatsApp; sem eles o cartão não mostra o atalho (nada fixo no código). */
  loja: DadosLojaLinks | null;
}

/** Cartão reconhecível por imagem, nome, categoria e preço; selo opcional (RN-27, RN-32). */
export function CartaoProduto({ produto, loja }: Props) {
  const conversa = linkConversa(loja, mensagemDoCartao(produto));
  return (
    <article className="cartao-produto">
      <Link to={`/produto/${produto.id}`} className="cartao-produto__link">
        <ImagemProduto src={produto.imagem_url} alt={produto.nome} className="cartao-produto__imagem" />
        <span className="cartao-produto__nome">{produto.nome}</span>
      </Link>
      {produto.selo ? <span className="selo-produto">{produto.selo}</span> : null}
      <p className="cartao-produto__categoria">{produto.categoria.nome}</p>
      <p className="cartao-produto__preco">{formatarPreco(produto.preco)}</p>
      {conversa ? (
        <a
          className="botao botao--whatsapp cartao-produto__contato"
          href={conversa}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Conversar no WhatsApp sobre ${produto.nome}`}
        >
          WhatsApp
        </a>
      ) : null}
    </article>
  );
}

interface PropsLista {
  produtos: ProdutoResumo[];
  loja: DadosLojaLinks | null;
  rotulo: string;
}

export function ListaProdutos({ produtos, loja, rotulo }: PropsLista) {
  return (
    <ul className="grade-produtos" aria-label={rotulo}>
      {produtos.map((p) => (
        <li key={p.id}>
          <CartaoProduto produto={p} loja={loja} />
        </li>
      ))}
    </ul>
  );
}
