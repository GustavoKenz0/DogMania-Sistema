import { useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import { TelaComRecurso } from "../componentes/estado/TelaComRecurso";
import type { DadosLojaLinks } from "../componentes/navegacao/linksDaLoja";
import { urlCatalogo } from "../componentes/navegacao/filtrosCatalogo";
import { useRecurso } from "../hooks/useRecurso";
import { listarRelacionados, obterProduto } from "./catalogoApi";
import type { ProdutoDetalhe, ProdutoResumo } from "./catalogoApi";
import { ListaProdutos } from "./CartaoProduto";
import { ContatoLoja } from "./ContatoLoja";
import { formatarPreco } from "./formatos";
import { ImagemProduto } from "./ImagemProduto";
import { comMensagemDeDisponibilidade } from "./disponibilidade";
import { useDadosLoja } from "./useDadosLoja";
import { linkConversa, mensagemDoProduto } from "./whatsapp";
import "./catalogo.css";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MENSAGEM_FALHA = "Não foi possível confirmar a disponibilidade deste produto agora.";
const naoEncontrado = (produto: ProdutoDetalhe | null) => produto === null;

/** RN-28/RN-19: nenhum dado do item, igual para inexistente, excluído e Sem estoque. */
function ProdutoNaoEncontrado() {
  return (
    <section aria-labelledby="titulo-produto" className="produto-ausente">
      <h1 id="titulo-produto">Produto não encontrado</h1>
      <p>O produto pode ter saído do catálogo.</p>
      <Link to="/catalogo" className="botao">
        Ver o catálogo
      </Link>
    </section>
  );
}

export function PaginaProduto() {
  const { id = "" } = useParams();
  if (!UUID.test(id)) return <ProdutoNaoEncontrado />;
  return <ProdutoCarregado id={id.toLowerCase()} />;
}

function ProdutoCarregado({ id }: { id: string }) {
  const loja = useDadosLoja();
  const carregar = useCallback((sinal: AbortSignal) => obterProduto(id, sinal), [id]);
  const { estado, recarregar } = useRecurso<ProdutoDetalhe | null>(
    carregar,
    { vazio: naoEncontrado },
    [id],
  );
  if (estado.tipo === "vazio") return <ProdutoNaoEncontrado />;
  // Falha e fora do ar falam de disponibilidade, com nova tentativa e WhatsApp (ADR-004, 2.4).
  const estadoTela = comMensagemDeDisponibilidade(estado, MENSAGEM_FALHA);
  return (
    <TelaComRecurso
      estado={estadoTela}
      recarregar={recarregar}
      rotuloCarregando="Carregando produto…"
      tituloVazio="Produto não encontrado"
      acoesFalha={<ContatoLoja loja={loja} />}
    >
      {(produto) =>
        produto ? (
          <>
            <DetalheDoProduto produto={produto} loja={loja} />
            <Relacionados id={produto.id} loja={loja} />
          </>
        ) : null
      }
    </TelaComRecurso>
  );
}

function DetalheDoProduto({ produto, loja }: { produto: ProdutoDetalhe; loja: DadosLojaLinks | null }) {
  const conversa = linkConversa(loja, mensagemDoProduto(produto));
  return (
    <article className="produto" aria-labelledby="titulo-produto">
      <ImagemProduto src={produto.imagem_url} alt={produto.nome} className="produto__imagem" prioridade />
      <div className="produto__dados">
        <h1 id="titulo-produto">{produto.nome}</h1>
        {produto.selo ? <span className="selo-produto">{produto.selo}</span> : null}
        <p className="produto__classificacao">
          <Link to={urlCatalogo({ categoria: produto.categoria.id })}>{produto.categoria.nome}</Link>
          {produto.subcategoria ? <span> › {produto.subcategoria.nome}</span> : null}
        </p>
        <p className="produto__preco">{formatarPreco(produto.preco)}</p>
        <p className="produto__descricao">{produto.descricao}</p>
        {conversa ? (
          <a className="botao botao--whatsapp" href={conversa} target="_blank" rel="noopener noreferrer">
            Conversar no WhatsApp
          </a>
        ) : null}
        <p className="produto__aviso">
          A conversa é uma consulta: a loja confirma disponibilidade, preço, entrega ou retirada e
          formas de pagamento.
        </p>
      </div>
    </article>
  );
}

/** RN-29: até 4 da mesma categoria. Sem itens, ou se a consulta falhar, a seção não aparece. */
function Relacionados({ id, loja }: { id: string; loja: DadosLojaLinks | null }) {
  const carregar = useCallback((sinal: AbortSignal) => listarRelacionados(id, sinal), [id]);
  const { estado } = useRecurso<ProdutoResumo[]>(carregar, {}, [id]);
  if (estado.tipo !== "sucesso") return null;
  return (
    <section aria-labelledby="titulo-relacionados" className="relacionados">
      <h2 id="titulo-relacionados">Produtos relacionados</h2>
      <ListaProdutos produtos={estado.dados} loja={loja} rotulo="Produtos relacionados" />
    </section>
  );
}
