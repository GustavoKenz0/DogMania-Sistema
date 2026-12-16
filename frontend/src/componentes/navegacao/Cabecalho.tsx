import { Link, useLocation } from "react-router-dom";
import { useRecurso } from "../../hooks/useRecurso";
import { useMudancasCatalogo } from "../../sincronizacao/useMudancasCatalogo";
import { BuscaCabecalho } from "./BuscaCabecalho";
import { CAMINHO_CATALOGO, lerFiltros, validarFiltros } from "./filtrosCatalogo";
import { linkWhatsapp } from "./linksDaLoja";
import { MenuCategorias } from "./MenuCategorias";
import { listarCategorias, obterLoja } from "./navegacaoApi";
import "./navegacao.css";

export const CAMINHO_LOGO = "/marca/logo-dogmania.png";
const nuncaVazio = () => false;

/** Cabeçalho público (F02): logo oficial (RN-46), busca, contato e menu de categorias do cadastro. */
export function Cabecalho() {
  const local = useLocation();
  const categorias = useRecurso(listarCategorias);
  const loja = useRecurso(obterLoja, { vazio: nuncaVazio });
  useMudancasCatalogo("categorias", categorias.recarregar);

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
        {whatsapp ? (
          <a className="cabecalho__contato" href={whatsapp} target="_blank" rel="noopener noreferrer">
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20">
              <path
                d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
            <span>
              WhatsApp<span className="visualmente-oculto"> da loja (abre em nova aba)</span>
            </span>
          </a>
        ) : null}
      </div>
      <MenuCategorias
        estado={categorias.estado}
        recarregar={categorias.recarregar}
        filtros={filtrosCatalogo}
      />
    </header>
  );
}
