import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useRecurso } from "../../hooks/useRecurso";
import { useMudancasCatalogo } from "../../sincronizacao/useMudancasCatalogo";
import { Icone } from "../icones/Icone";
import { BuscaCabecalho } from "./BuscaCabecalho";
import { CAMINHO_CATALOGO, lerFiltros, validarFiltros } from "./filtrosCatalogo";
import { linkWhatsapp } from "./linksDaLoja";
import { MenuCategorias } from "./MenuCategorias";
import { useRecursoLoja } from "../layout/ProvedorLoja";
import { listarCategorias } from "./navegacaoApi";
import "./navegacao.css";

/** WebP com transparência (qualidade 90, 26 KB contra 85 KB do PNG anterior; RNF-05, 18/12/2026). */
export const CAMINHO_LOGO = "/marca/logo-dogmania.webp";

/**
 * Cabeçalho público (F02): logo oficial (RN-46), busca, contato e menu de categorias do cadastro.
 * Visual copiado do site anterior: logo, busca larga, atalho para o início e "Fale com a loja".
 */
/**
 * Publica a altura do cabeçalho em --altura-cabecalho. No computador ele é fixo (sticky) e o
 * scroll-padding-top do html usa essa altura para que o elemento com foco nunca fique escondido
 * atrás dele (WCAG 2.4.11).
 */
function useAlturaDoCabecalho() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const cabecalho = ref.current;
    if (!cabecalho || typeof ResizeObserver === "undefined") return;
    const raiz = document.documentElement;
    const publicar = () =>
      raiz.style.setProperty("--altura-cabecalho", `${Math.ceil(cabecalho.getBoundingClientRect().height)}px`);
    const observador = new ResizeObserver(publicar);
    observador.observe(cabecalho);
    publicar();
    return () => {
      observador.disconnect();
      raiz.style.removeProperty("--altura-cabecalho");
    };
  }, []);
  return ref;
}

export function Cabecalho() {
  const local = useLocation();
  const refCabecalho = useAlturaDoCabecalho();
  const categorias = useRecurso(listarCategorias);
  const loja = useRecursoLoja();
  // RF-COM-04 (S7): relê o menu mantendo o atual na tela.
  useMudancasCatalogo("categorias", categorias.atualizar);

  // Validados uma vez só, contra o cadastro quando ele já chegou; busca e menu usam o mesmo objeto (S8).
  const lidos = local.pathname === CAMINHO_CATALOGO ? lerFiltros(new URLSearchParams(local.search)) : null;
  const filtrosCatalogo =
    lidos && categorias.estado.tipo === "sucesso" ? validarFiltros(lidos, categorias.estado.dados) : lidos;
  const whatsapp = loja.estado.tipo === "sucesso" ? linkWhatsapp(loja.estado.dados) : null;

  return (
    <header ref={refCabecalho} className="cabecalho">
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
