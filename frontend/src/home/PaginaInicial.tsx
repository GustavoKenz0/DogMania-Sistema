import { Link } from "react-router-dom";
import { linkMapa, linkWhatsapp } from "../componentes/navegacao/linksDaLoja";
import { obterLoja } from "../componentes/navegacao/navegacaoApi";
import { CAMINHO_CATALOGO } from "../componentes/navegacao/filtrosCatalogo";
import { TelaComRecurso } from "../componentes/estado/TelaComRecurso";
import { useRecurso } from "../hooks/useRecurso";
import { useMudancasCatalogo } from "../sincronizacao/useMudancasCatalogo";
import { BANNERS } from "./banners";
import { CartaoDestaque } from "./CartaoDestaque";
import { Carrossel } from "./Carrossel";
import { listarDestaques } from "./homeApi";
import "./home.css";

const nuncaVazio = () => false;

/** Página inicial (F01): marca, banners, até 4 destaques automáticos (RN-30) e atalhos. */
export function PaginaInicial() {
  const destaques = useRecurso(listarDestaques);
  const loja = useRecurso(obterLoja, { vazio: nuncaVazio });
  useMudancasCatalogo("produtos", destaques.recarregar);

  const dadosLoja = loja.estado.tipo === "sucesso" ? loja.estado.dados : null;
  const whatsapp = dadosLoja ? linkWhatsapp(dadosLoja) : null;
  const mapa = dadosLoja ? linkMapa(dadosLoja) : null;

  const contatoNaFalha = whatsapp ? (
    <a className="botao botao--secundario" href={whatsapp} target="_blank" rel="noopener noreferrer">
      Falar com a loja pelo WhatsApp<span className="visualmente-oculto"> (abre em nova aba)</span>
    </a>
  ) : null;

  return (
    <div className="home">
      <div className="home__apresentacao">
        <h1 id="titulo-pagina" className="home__titulo">
          Dogmania Pet Shop
        </h1>
        <p className="home__slogan">Pet shop em Maringá/PR. Escolha no site e combine a compra pelo WhatsApp.</p>
      </div>

      <Carrossel banners={BANNERS} />

      <nav aria-label="Atalhos" className="home__atalhos">
        <ul className="atalhos">
          <li>
            <Link to={CAMINHO_CATALOGO} className="atalho">
              <span className="atalho__titulo">Ver todos os produtos</span>
              <span className="atalho__texto">Busque e filtre por categoria</span>
            </Link>
          </li>
          {whatsapp ? (
            <li>
              <a href={whatsapp} className="atalho" target="_blank" rel="noopener noreferrer">
                <span className="atalho__titulo">Falar no WhatsApp</span>
                <span className="atalho__texto">
                  Tire dúvidas e combine a compra<span className="visualmente-oculto"> (abre em nova aba)</span>
                </span>
              </a>
            </li>
          ) : null}
          {mapa ? (
            <li>
              <a href={mapa} className="atalho" target="_blank" rel="noopener noreferrer">
                <span className="atalho__titulo">Ver a loja no mapa</span>
                <span className="atalho__texto">
                  {dadosLoja?.endereco}
                  <span className="visualmente-oculto"> (abre em nova aba)</span>
                </span>
              </a>
            </li>
          ) : null}
        </ul>
      </nav>

      <section className="home__destaques" aria-labelledby="titulo-destaques">
        <h2 id="titulo-destaques">Novidades da loja</h2>
        <p className="home__subtitulo">Os produtos que chegaram por último.</p>
        <TelaComRecurso
          estado={destaques.estado}
          recarregar={destaques.recarregar}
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
    </div>
  );
}
