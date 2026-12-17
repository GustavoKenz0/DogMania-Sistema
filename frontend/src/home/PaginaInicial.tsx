import { Link } from "react-router-dom";
import { DesenhoPet, desenhoDaCategoria } from "../componentes/icones/DesenhoPet";
import type { TipoDesenho } from "../componentes/icones/DesenhoPet";
import { Icone } from "../componentes/icones/Icone";
import { linkMapa, linkWhatsapp } from "../componentes/navegacao/linksDaLoja";
import { useRecursoLoja } from "../componentes/layout/ProvedorLoja";
import { listarCategorias } from "../componentes/navegacao/navegacaoApi";
import { CAMINHO_CATALOGO, urlCatalogo } from "../componentes/navegacao/filtrosCatalogo";
import type { CategoriaMenu } from "../componentes/navegacao/tipos";
import { CategoriasDesatualizadas } from "../componentes/estado/EstadosDaTela";
import { TelaComRecurso } from "../componentes/estado/TelaComRecurso";
import { useRecurso } from "../hooks/useRecurso";
import { useMudancasCatalogo } from "../sincronizacao/useMudancasCatalogo";
import { BANNERS } from "./banners";
import { CartaoDestaque } from "./CartaoDestaque";
import { Carrossel } from "./Carrossel";
import { listarDestaques, listarPromocoes } from "./homeApi";
import "./home.css";

const EXTERNO = { target: "_blank", rel: "noopener noreferrer" } as const;

/** Cartões de "Um cuidado para cada rotina" (site anterior). Só aparecem se a categoria existir no cadastro. */
const ROTINAS: { desenho: TipoDesenho; texto: string; fundo: string }[] = [
  { desenho: "pote", texto: "Boas escolhas para a hora de comer.", fundo: "rotina--amarela" },
  { desenho: "banho", texto: "Carinho também nos pequenos cuidados.", fundo: "rotina--azul" },
  { desenho: "brinquedo", texto: "Mais diversão para os melhores momentos.", fundo: "rotina--lilas" },
];

function rotinasDoCadastro(categorias: CategoriaMenu[]) {
  return ROTINAS.flatMap((rotina) => {
    const categoria = categorias.find((c) => desenhoDaCategoria(c.nome) === rotina.desenho);
    return categoria ? [{ ...rotina, categoria }] : [];
  });
}

/** Página inicial (F01): marca, banners, até 4 destaques automáticos (RN-30) e atalhos. Visual do site anterior. */
export function PaginaInicial() {
  const destaques = useRecurso(listarDestaques);
  const loja = useRecursoLoja();
  const categorias = useRecurso(listarCategorias);
  // Faixa opcional (ADR-007): sem promoções ou com falha na leitura, simplesmente não aparece.
  const promocoes = useRecurso(listarPromocoes);
  // RF-COM-04 (S7): o aviso de outra aba relê mantendo os dados atuais na tela.
  useMudancasCatalogo("produtos", destaques.atualizar);
  useMudancasCatalogo("produtos", promocoes.atualizar);
  useMudancasCatalogo("categorias", categorias.atualizar);

  const dadosLoja = loja.estado.tipo === "sucesso" ? loja.estado.dados : null;
  const whatsapp = dadosLoja ? linkWhatsapp(dadosLoja) : null;
  const mapa = dadosLoja ? linkMapa(dadosLoja) : null;
  const rotinas = categorias.estado.tipo === "sucesso" ? rotinasDoCadastro(categorias.estado.dados) : [];
  // Promoção sem confirmação (releitura que falhou) também some: preço especial não pode ficar velho.
  const itensPromocao =
    promocoes.estado.tipo === "sucesso" && !promocoes.estado.desatualizado ? promocoes.estado.dados : [];

  const contatoNaFalha = whatsapp ? (
    <a className="botao botao--secundario" href={whatsapp} {...EXTERNO}>
      Falar com a loja pelo WhatsApp<span className="visualmente-oculto"> (abre em nova aba)</span>
    </a>
  ) : null;

  return (
    <div className="home">
      <section className="faixa home__apresentacao" aria-labelledby="titulo-pagina">
        <div className="home__apresentacao-texto">
          <p className="sobretitulo">Dogmania · pertinho de você e do seu pet</p>
          <h1 id="titulo-pagina" className="visualmente-oculto">
            Dogmania Pet Shop
          </h1>
          <p className="home__chamada" aria-hidden="true">
            Carinho em cada escolha.
          </p>
          <p className="home__slogan">Tudo para deixar a vida do seu melhor amigo mais feliz.</p>
        </div>
        {dadosLoja ? (
          <p className="home__cidade">
            <Icone nome="local" tamanho={17} />
            {`${dadosLoja.cidade}, ${dadosLoja.uf}`}
          </p>
        ) : null}
      </section>

      <Carrossel banners={BANNERS} />

      <nav aria-label="Atalhos" className="home__atalhos">
        <ul className="atalhos">
          {whatsapp ? (
            <li>
              <a href={whatsapp} className="atalho" {...EXTERNO}>
                <span className="atalho__icone">
                  <Icone nome="conversa" tamanho={22} />
                </span>
                <span className="atalho__textos">
                  <span className="atalho__titulo">Peça pelo WhatsApp</span>
                  <span className="atalho__texto">
                    Converse com a nossa equipe<span className="visualmente-oculto"> (abre em nova aba)</span>
                  </span>
                </span>
                <Icone nome="setaDiagonal" tamanho={16} className="atalho__seta" />
              </a>
            </li>
          ) : null}
          {mapa ? (
            <li>
              <a href={mapa} className="atalho" {...EXTERNO}>
                <span className="atalho__icone">
                  <Icone nome="local" tamanho={22} />
                </span>
                <span className="atalho__textos">
                  <span className="atalho__titulo">Visite a nossa loja</span>
                  <span className="atalho__texto">
                    {dadosLoja?.endereco}
                    <span className="visualmente-oculto"> — ver no mapa (abre em nova aba)</span>
                  </span>
                </span>
                <Icone nome="setaDiagonal" tamanho={16} className="atalho__seta" />
              </a>
            </li>
          ) : null}
          <li>
            <Link to={CAMINHO_CATALOGO} className="atalho">
              <span className="atalho__icone">
                <Icone nome="coracao" tamanho={22} />
              </span>
              <span className="atalho__textos">
                <span className="atalho__titulo">Cuidado para cada pet</span>
                <span className="atalho__texto">Ver todos os produtos</span>
              </span>
              <Icone nome="setaDireita" tamanho={16} className="atalho__seta" />
            </Link>
          </li>
        </ul>
      </nav>

      <section className="home__destaques" aria-labelledby="titulo-destaques">
        <div className="home__cabeca-secao">
          <div>
            <p className="sobretitulo">Boas escolhas, todos os dias</p>
            <h2 id="titulo-destaques" className="home__titulo-secao">
              Novidades da loja
            </h2>
            <p className="home__subtitulo">Encontre o próximo favorito do seu pet.</p>
          </div>
          <Link to={CAMINHO_CATALOGO} className="botao botao--secundario home__explorar">
            Explorar catálogo <Icone nome="setaDireita" tamanho={17} />
          </Link>
        </div>
        <TelaComRecurso
          estado={destaques.estado}
          recarregar={destaques.recarregar}
          atualizar={destaques.atualizar}
          rotuloCarregando="Carregando as novidades…"
          tituloVazio="Ainda não há novidades por aqui."
          descricaoVazio="Veja todos os produtos no catálogo."
          acoesFalha={contatoNaFalha}
        >
          {(itens) => (
            <ul className="destaques">
              {itens.map((produto) => (
                <li key={produto.id}>
                  <CartaoDestaque produto={produto} />
                </li>
              ))}
            </ul>
          )}
        </TelaComRecurso>
      </section>

      {itensPromocao.length > 0 ? (
        <section className="faixa home__promocoes" aria-labelledby="titulo-promocoes">
          <div className="home__cabeca-secao">
            <div>
              <p className="sobretitulo home__promocoes-sobretitulo">
                <Icone nome="coracao" tamanho={14} />
                Aproveite enquanto durar
              </p>
              <h2 id="titulo-promocoes" className="home__titulo-secao">
                Promoções
              </h2>
              <p className="home__subtitulo">Produtos com preço especial na Dogmania.</p>
            </div>
            <Link to={urlCatalogo({ promocao: true })} className="botao botao--destaque home__explorar">
              Ver todas as promoções <Icone nome="setaDireita" tamanho={17} />
            </Link>
          </div>
          <ul className="destaques">
            {itensPromocao.map((produto) => (
              <li key={produto.id}>
                <CartaoDestaque produto={produto} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {rotinas.length > 0 ? (
        <section className="faixa home__rotinas" aria-labelledby="titulo-rotinas">
          <p className="sobretitulo">Para todos os momentos</p>
          <h2 id="titulo-rotinas" className="home__titulo-secao">
            Um cuidado para cada rotina.
          </h2>
          {categorias.estado.tipo === "sucesso" && categorias.estado.desatualizado ? (
            <CategoriasDesatualizadas
              consequencia="Os atalhos podem estar desatualizados."
              onTentarNovamente={categorias.atualizar}
              relendo={categorias.pendente}
            />
          ) : null}
          <ul className="rotinas">
            {rotinas.map(({ categoria, desenho, texto, fundo }) => (
              <li key={categoria.id}>
                <Link to={urlCatalogo({ categoria: categoria.id })} className={`rotina ${fundo}`}>
                  <span className="rotina__pet">
                    <DesenhoPet tipo={desenho} />
                  </span>
                  <span className="rotina__textos">
                    <span className="rotina__nome">{categoria.nome}</span>
                    <span className="rotina__texto">{texto}</span>
                  </span>
                  <span className="rotina__seta">
                    <Icone nome="setaDireita" tamanho={19} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {whatsapp ? (
        <section className="home__ajuda" aria-labelledby="titulo-ajuda">
          <div className="home__ajuda-texto">
            <p className="sobretitulo">Pode chamar a Dogmania</p>
            <h2 id="titulo-ajuda" className="home__titulo-secao">
              Uma ajudinha para escolher?
            </h2>
            <p>
              Conte o que seu pet precisa. Nossa equipe ajuda você a encontrar os produtos da loja e combinar a
              compra pelo WhatsApp.
            </p>
            <a href={whatsapp} className="botao" {...EXTERNO}>
              <Icone nome="conversa" tamanho={19} />
              Conversar com a loja
              <span className="visualmente-oculto"> pelo WhatsApp (abre em nova aba)</span>
              <Icone nome="setaDiagonal" tamanho={17} />
            </a>
          </div>
          <div className="home__ajuda-pets" aria-hidden="true">
            <span>
              <DesenhoPet tipo="cao" />
            </span>
            <span>
              <DesenhoPet tipo="gato" />
            </span>
          </div>
        </section>
      ) : null}
    </div>
  );
}
