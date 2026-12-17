import { Link, useLocation } from "react-router-dom";
import { useRecurso } from "../../hooks/useRecurso";
import { useMudancasCatalogo } from "../../sincronizacao/useMudancasCatalogo";
import { Icone } from "../icones/Icone";
import { BuscaCabecalho } from "./BuscaCabecalho";
import { CAMINHO_CATALOGO, lerFiltros, validarFiltros } from "./filtrosCatalogo";
import { linkWhatsapp } from "./linksDaLoja";
import { MenuCategorias } from "./MenuCategorias";
import { listarCategorias, obterLoja } from "./navegacaoApi";
import "./navegacao.css";

export const CAMINHO_LOGO = "/marca/logo-dogmania.png";
const nuncaVazio = () => false;

/**
 * Cabeçalho público (F02): logo oficial (RN-46), busca, contato e menu de categorias do cadastro.
 * Visual copiado do site anterior: logo, busca larga, atalho para o início e "Fale com a loja".
 */
export function Cabecalho() {
  const local = useLocation();
  const categorias = useRecurso(listarCategorias);
  const loja = useRecurso(obterLoja, { vazio: nuncaVazio });
  // RF-COM-04 (S7): relê o menu mantendo o atual na tela.
  useMudancasCatalogo("categorias", categorias.atualizar);

  // Validados uma vez só, contra o cadastro quando ele já chegou; busca e menu usam o mesmo objeto (S8).
  const lidos = local.pathname === CAMINHO_CATALOGO ? lerFiltros(new URLSearchParams(local.search)) : null;
  const filtrosCatalogo =
    lidos && categorias.estado.tipo === "sucesso" ? validarFiltros(lidos, categorias.estado.dados) : lidos;
  const whatsapp = loja.estado.tipo === "sucesso" ? linkWhatsapp(loja.estado.dados) : null;

  return (
    <header className="cabecalho">
      <div className="container cabecalho__conteudo">
        <Link to="/" className="marca">
          <img
            className="marca__logo"
            src={CAMINHO_LOGO}
            alt="Dogmania Pet Shop — página inicial"
            width={480}
            height={317}
          />
        </Link>
        <BuscaCabecalho key={local.search} filtros={filtrosCatalogo ?? {}} />
        <div className="cabecalho__acoes">
          <Link to="/" className="cabecalho__inicio">
            <Icone nome="casa" tamanho={21} />
            <span className="visualmente-oculto">Ir para o início</span>
          </Link>
          {whatsapp ? (
            <a className="cabecalho__contato" href={whatsapp} target="_blank" rel="noopener noreferrer">
              <span className="cabecalho__contato-icone">
                <Icone nome="conversa" tamanho={22} />
              </span>
              <span>
                <span className="cabecalho__contato-chamada">Precisa de ajuda?</span>
                <span className="cabecalho__contato-rotulo">
                  Fale com a loja
                  <span className="visualmente-oculto"> pelo WhatsApp (abre em nova aba)</span>
                  <Icone nome="setaDiagonal" tamanho={14} />
                </span>
              </span>
            </a>
          ) : null}
        </div>
      </div>
      <MenuCategorias
        estado={categorias.estado}
        recarregar={categorias.recarregar}
        atualizar={categorias.atualizar}
        filtros={filtrosCatalogo}
      />
    </header>
  );
}
