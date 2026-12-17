import { useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import { TelaComRecurso } from "../componentes/estado/TelaComRecurso";
import { Icone } from "../componentes/icones/Icone";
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
import { useDadosLoja } from "../componentes/layout/ProvedorLoja";
import { linkConversa, mensagemDoProduto } from "./whatsapp";
import "./catalogo.css";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MENSAGEM_FALHA = "Não foi possível confirmar a disponibilidade deste produto agora.";
const naoEncontrado = (produto: ProdutoDetalhe | null) => produto === null;

/** RN-28/RN-19: nenhum dado do item, igual para inexistente, excluído e Sem estoque. */
function ProdutoNaoEncontrado() {
  return (
    <section aria-labelledby="titulo-produto" className="produto-ausente">
      <p className="produto-ausente__codigo" aria-hidden="true">
        404
      </p>
      <h1 id="titulo-produto">Produto não encontrado</h1>
      <p>O produto pode ter saído do catálogo. Veja o que temos disponível agora.</p>
      <Link to="/catalogo" className="botao botao--destaque">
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
    <>
      <nav aria-label="Trilha de navegação" className="trilha">
        <Link to="/">Início</Link>
        <Icone nome="proximo" tamanho={16} />
        <Link to="/catalogo">Catálogo</Link>
        <Icone nome="proximo" tamanho={16} />
        <span aria-current="page">{produto.nome}</span>
      </nav>
      <article className="produto" aria-labelledby="titulo-produto">
        <figure className="produto__foto">
          <ImagemProduto src={produto.imagem_url} alt={produto.nome} className="produto__imagem" prioridade />
          {produto.selo ? <span className="selo-produto">{produto.selo}</span> : null}
        </figure>
        <div className="produto__dados">
          <p className="produto__classificacao">
            <Link to={urlCatalogo({ categoria: produto.categoria.id })}>{produto.categoria.nome}</Link>
            {produto.subcategoria ? <span> › {produto.subcategoria.nome}</span> : null}
          </p>
          <h1 id="titulo-produto">{produto.nome}</h1>
          <p className="produto__descricao">{produto.descricao}</p>
          <p className="produto__caixa-preco">
            <span className="produto__preco">{formatarPreco(produto.preco)}</span>
            <span className="produto__preco-rotulo">preço anunciado</span>
          </p>
          <div className="produto__acoes">
            {conversa ? (
              <a
                className="botao botao--destaque botao--whatsapp produto__comprar"
                href={conversa}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icone nome="conversa" />
                Conversar no WhatsApp
              </a>
            ) : null}
            <Link to="/catalogo" className="botao botao--secundario produto__continuar">
              Continuar comprando
            </Link>
          </div>
          <p className="produto__aviso">
            A conversa é uma consulta: a loja confirma disponibilidade, preço, entrega ou retirada e
            formas de pagamento.
          </p>
          <ul className="produto__garantias">
            <li>
              <Icone nome="caminhao" />
              <span>
                <strong>Entrega ou retirada </strong>combinadas direto no atendimento.
              </span>
            </li>
            <li>
              <Icone nome="escudo" />
              <span>
                <strong>Disponibilidade </strong>confirmada pela loja no WhatsApp.
              </span>
            </li>
            <li>
              <Icone nome="carteira" />
              <span>
                <strong>Pagamento </strong>combinado com a nossa equipe no atendimento.
              </span>
            </li>
          </ul>
        </div>
      </article>
    </>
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
      <p className="relacionados__apoio">Outros produtos da Dogmania para o seu pet.</p>
      <ListaProdutos produtos={estado.dados} loja={loja} rotulo="Produtos relacionados" />
    </section>
  );
}
