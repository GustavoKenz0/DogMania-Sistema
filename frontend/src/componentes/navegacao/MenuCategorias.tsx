import { useEffect, useId, useReducer, useRef } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { Link } from "react-router-dom";
import type { EstadoRecurso } from "../../hooks/useRecurso";
import { DesenhoPet, desenhoDaCategoria } from "../icones/DesenhoPet";
import type { TipoDesenho } from "../icones/DesenhoPet";
import { Icone } from "../icones/Icone";
import { estadoInicialMenu, fundoEscurecido, reduzirMenu } from "./estadoMenu";
import type { AcaoMenu } from "./estadoMenu";
import { urlCatalogo } from "./filtrosCatalogo";
import type { FiltrosCatalogo } from "./filtrosCatalogo";
import type { CategoriaMenu } from "./tipos";

interface Props {
  estado: EstadoRecurso<CategoriaMenu[]>;
  recarregar: () => void;
  /** Nova tentativa que mantém o menu atual na tela (releitura que falhou). */
  atualizar?: () => void;
  /** Filtros do catálogo já validados pelo cabeçalho (os mesmos da busca, S8); `null` fora do catálogo. */
  filtros: FiltrosCatalogo | null;
}

const SELETOR_OPCAO = "a[href]";

/** Passagem do ponteiro só abre em aparelho com mouse de verdade e tela larga (S6). */
const CONSULTA_PASSAGEM = "(hover: hover) and (pointer: fine) and (min-width: 768px)";
function podeAbrirPorPassagem(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(CONSULTA_PASSAGEM).matches;
}

/** Nome da categoria com o bichinho que aparece ao passar o mouse (site anterior). */
function RotuloCategoria({ nome, desenho }: { nome: string; desenho: TipoDesenho }) {
  return (
    <>
      <span className="navegacao__pet" aria-hidden="true">
        <span className="navegacao__pet-movimento">
          <DesenhoPet tipo={desenho} />
        </span>
      </span>
      <span className="navegacao__rotulo">{nome}</span>
    </>
  );
}

function focarConteudo() {
  document.getElementById("conteudo")?.focus();
}

function moverFoco(painel: HTMLElement, passo: 1 | -1 | "inicio" | "fim") {
  const opcoes = [...painel.querySelectorAll<HTMLElement>(SELETOR_OPCAO)];
  if (opcoes.length === 0) return;
  const atual = opcoes.indexOf(document.activeElement as HTMLElement);
  let proximo: number;
  if (passo === "inicio") proximo = 0;
  else if (passo === "fim") proximo = opcoes.length - 1;
  else proximo = (atual + passo + opcoes.length) % opcoes.length;
  opcoes[proximo]?.focus();
}

/**
 * Menu "Todos" + categorias do cadastro (F02, RN-09, RN-24). Padrão "disclosure navigation" da
 * WAI-ARIA APG: o link da categoria sempre filtra; o botão ao lado abre as subcategorias por mouse
 * (passagem), teclado (Enter, Espaço, Seta para baixo) e toque. Fecha por Escape, clique fora ou escolha.
 */
export function MenuCategorias({ estado, recarregar, atualizar, filtros }: Props) {
  const [menu, despachar] = useReducer(reduzirMenu, estadoInicialMenu);
  const raiz = useRef<HTMLDivElement>(null);
  const alternarLista = useRef<HTMLButtonElement>(null);
  const botoes = useRef(new Map<string, HTMLButtonElement>());
  const paineis = useRef(new Map<string, HTMLDivElement>());
  const ultimoPonteiro = useRef<string | null>(null);
  const idLista = useId();
  const aberto = fundoEscurecido(menu);

  const categorias = estado.tipo === "sucesso" ? estado.dados : [];
  const busca = filtros?.busca;

  useEffect(() => {
    if (!aberto) return;
    function aoTocarFora(evento: Event) {
      if (!raiz.current?.contains(evento.target as Node)) despachar({ tipo: "fecharTudo" });
    }
    document.addEventListener("pointerdown", aoTocarFora);
    return () => document.removeEventListener("pointerdown", aoTocarFora);
  }, [aberto]);

  function aoEscolher(evento: MouseEvent<HTMLAnchorElement>) {
    despachar({ tipo: "fecharTudo" });
    if (!evento.metaKey && !evento.ctrlKey && !evento.shiftKey) focarConteudo();
  }

  function aoTeclarNaRaiz(evento: KeyboardEvent<HTMLDivElement>) {
    if (evento.key !== "Escape" || !aberto) return;
    evento.preventDefault();
    // Só devolve o foco se ele estiver dentro do que vai fechar (S5); senão, fecha sem mexer no foco.
    const ativo = document.activeElement;
    let destino: HTMLElement | null = null;
    if (menu.categoriaAberta) {
      const botao = botoes.current.get(menu.categoriaAberta) ?? null;
      if (botao?.closest("li")?.contains(ativo)) destino = botao;
    } else if (document.getElementById(idLista)?.contains(ativo) || alternarLista.current === ativo) {
      destino = alternarLista.current;
    }
    despachar({ tipo: "escape" });
    destino?.focus();
  }

  function abrirEFocar(id: string, passo: "inicio" | "fim") {
    flushSync(() => despachar({ tipo: "abrirCategoria", id }));
    const painel = paineis.current.get(id);
    if (painel) moverFoco(painel, passo);
  }

  function aoTeclarNoBotao(evento: KeyboardEvent<HTMLButtonElement>, id: string) {
    ultimoPonteiro.current = null; // Enter/Espaço do teclado sempre alternam (S4)
    if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      evento.preventDefault();
      abrirEFocar(id, evento.key === "ArrowDown" ? "inicio" : "fim");
    }
  }

  function aoTeclarNoPainel(evento: KeyboardEvent<HTMLDivElement>) {
    const passos: Record<string, 1 | -1 | "inicio" | "fim"> = {
      ArrowDown: 1,
      ArrowUp: -1,
      Home: "inicio",
      End: "fim",
    };
    const passo = passos[evento.key];
    if (passo === undefined) return;
    evento.preventDefault();
    moverFoco(evento.currentTarget, passo);
  }

  function aoClicarNoBotao(id: string) {
    // Com mouse, a passagem do ponteiro já abriu: o clique confirma em vez de fechar.
    const acao: AcaoMenu =
      ultimoPonteiro.current === "mouse" ? { tipo: "abrirCategoria", id } : { tipo: "alternarCategoria", id };
    ultimoPonteiro.current = null;
    despachar(acao);
  }

  const aoEntrar = (evento: PointerEvent, id: string) => {
    if (evento.pointerType === "mouse" && podeAbrirPorPassagem()) despachar({ tipo: "abrirCategoria", id });
  };
  const aoSair = (evento: PointerEvent, id: string) => {
    ultimoPonteiro.current = null; // ponteiro que saiu sem clicar não decide o próximo Enter (S4)
    if (evento.pointerType === "mouse") despachar({ tipo: "fecharCategoria", id });
  };

  const todosAtual = filtros !== null && !filtros.categoria;

  return (
    <div className="navegacao" ref={raiz} onKeyDown={aoTeclarNaRaiz}>
      <nav aria-label="Categorias" className="container navegacao__barra">
        <button
          ref={alternarLista}
          type="button"
          className="navegacao__alternar"
          aria-expanded={menu.listaAberta}
          aria-controls={idLista}
          onClick={() => despachar({ tipo: "alternarLista" })}
        >
          <Icone nome="menu" />
          Categorias
        </button>
        <p className="navegacao__dica" aria-hidden="true">
          <span>Encontre por categoria</span>
          <span>
            Deslize <Icone nome="proximo" tamanho={13} />
          </span>
        </p>
        <ul id={idLista} className={`navegacao__lista${menu.listaAberta ? " navegacao__lista--aberta" : ""}`}>
          <li className="navegacao__item">
            <Link
              to={urlCatalogo({ busca })}
              className="navegacao__link"
              aria-current={todosAtual ? "page" : undefined}
              onClick={aoEscolher}
            >
              <RotuloCategoria nome="Todos" desenho="pata" />
            </Link>
          </li>
          {categorias.map((categoria) => {
            const temSubcategorias = categoria.subcategorias.length > 0;
            const painelAberto = menu.categoriaAberta === categoria.id;
            const idPainel = `${idLista}-${categoria.id}`;
            return (
              <li
                key={categoria.id}
                className={`navegacao__item${painelAberto ? " navegacao__item--aberto" : ""}`}
                onPointerEnter={temSubcategorias ? (e) => aoEntrar(e, categoria.id) : undefined}
                onPointerLeave={temSubcategorias ? (e) => aoSair(e, categoria.id) : undefined}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    despachar({ tipo: "fecharCategoria", id: categoria.id });
                  }
                }}
              >
                <Link
                  to={urlCatalogo({ busca, categoria: categoria.id })}
                  className="navegacao__link"
                  aria-current={filtros?.categoria === categoria.id ? "page" : undefined}
                  onClick={aoEscolher}
                >
                  <RotuloCategoria nome={categoria.nome} desenho={desenhoDaCategoria(categoria.nome)} />
                </Link>
                {temSubcategorias ? (
                  <>
                    <button
                      ref={(el) => {
                        if (el) botoes.current.set(categoria.id, el);
                        else botoes.current.delete(categoria.id);
                      }}
                      type="button"
                      className="navegacao__abrir"
                      aria-expanded={painelAberto}
                      aria-controls={idPainel}
                      aria-label={`Subcategorias de ${categoria.nome}`}
                      onPointerDown={(e) => {
                        ultimoPonteiro.current = e.pointerType;
                      }}
                      onClick={() => aoClicarNoBotao(categoria.id)}
                      onKeyDown={(e) => aoTeclarNoBotao(e, categoria.id)}
                    >
                      <Icone nome="abaixo" tamanho={17} />
                    </button>
                    <div
                      ref={(el) => {
                        if (el) paineis.current.set(categoria.id, el);
                        else paineis.current.delete(categoria.id);
                      }}
                      id={idPainel}
                      className="navegacao__painel"
                      hidden={!painelAberto}
                      onKeyDown={aoTeclarNoPainel}
                    >
                      <ul className="navegacao__subcategorias">
                        {categoria.subcategorias.map((sub) => (
                          <li key={sub.id}>
                            <Link
                              to={urlCatalogo({ busca, categoria: categoria.id, subcategoria: sub.id })}
                              className="navegacao__sublink"
                              aria-current={filtros?.subcategoria === sub.id ? "page" : undefined}
                              onClick={aoEscolher}
                            >
                              <span>{sub.nome}</span>
                              <Icone nome="proximo" tamanho={17} />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </>
                ) : null}
              </li>
            );
          })}
          {estado.tipo === "carregando" ? (
            <li className="navegacao__item">
              <span className="navegacao__aviso" role="status">
                Carregando categorias…
              </span>
            </li>
          ) : null}
          {estado.tipo === "sucesso" && estado.desatualizado ? (
            <li className="navegacao__item">
              <button type="button" className="navegacao__tentar" onClick={atualizar ?? recarregar}>
                Não foi possível atualizar as categorias. Tentar de novo
              </button>
            </li>
          ) : null}
          {estado.tipo === "falha" || estado.tipo === "indisponivel" ? (
            <li className="navegacao__item">
              <button type="button" className="navegacao__tentar" onClick={recarregar}>
                Tentar carregar as categorias de novo
              </button>
            </li>
          ) : null}
        </ul>
      </nav>
      {createPortal(
        <div
          data-testid="fundo-menu"
          className={`navegacao__fundo${aberto ? " navegacao__fundo--visivel" : ""}`}
          aria-hidden="true"
          onPointerDown={() => despachar({ tipo: "fecharTudo" })}
        />,
        document.body,
      )}
    </div>
  );
}
