import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CategoriasDesatualizadas } from "../componentes/estado/EstadosDaTela";
import { TelaComRecurso } from "../componentes/estado/TelaComRecurso";
import { LIMITE_BUSCA, lerFiltros, validarFiltros } from "../componentes/navegacao/filtrosCatalogo";
import type { FiltrosCatalogo } from "../componentes/navegacao/filtrosCatalogo";
import { listarCategorias } from "../componentes/navegacao/navegacaoApi";
import type { CategoriaMenu } from "../componentes/navegacao/tipos";
import { Icone } from "../componentes/icones/Icone";
import { useAtualizacaoPeriodica } from "../hooks/useAtualizacaoPeriodica";
import { useRecurso } from "../hooks/useRecurso";
import { useMudancasCatalogo } from "../sincronizacao/useMudancasCatalogo";
import { buscarProdutos } from "./catalogoApi";
import type { PaginaProdutos } from "./catalogoApi";
import { ListaProdutos } from "./CartaoProduto";
import { ContatoLoja } from "./ContatoLoja";
import { comMensagemDeDisponibilidade } from "./disponibilidade";
import {
  INTERVALO_ATUALIZACAO_CATALOGO_MS,
  ORDENS,
  enderecoCatalogo,
  lerOrdem,
  lerPagina,
} from "./parametros";
import type { OrdemCatalogo } from "./parametros";
import { useDadosLoja } from "../componentes/layout/ProvedorLoja";
import "./catalogo.css";

/**
 * RF-CLI-09: falha e serviço fora do ar (503 ou rede) dizem que a disponibilidade não foi
 * confirmada, com nova tentativa e WhatsApp; nunca parecem vazio (decisão do tech-lead, ADR-004).
 */
const MENSAGEM_FALHA = "Não foi possível confirmar a disponibilidade dos produtos agora.";
/** Releitura que falhou com a lista na tela: a lista fica, mas não vale como confirmada. */
const MENSAGEM_DESATUALIZADA = `${MENSAGEM_FALHA} A lista abaixo pode estar desatualizada.`;

const semResultados = (pagina: PaginaProdutos) => pagina.total === 0;

function contagem(total: number): string {
  return total === 1 ? "1 produto encontrado" : `${total} produtos encontrados`;
}

/** Filtros válidos: sintaxe sempre; existência só quando a taxonomia carregou (RN-26). */
function useFiltros(categorias: CategoriaMenu[] | null) {
  const [parametros] = useSearchParams();
  const sintaticos = lerFiltros(parametros);
  const filtros = categorias ? validarFiltros(sintaticos, categorias) : sintaticos;
  return {
    filtros,
    pagina: lerPagina(parametros),
    ordem: lerOrdem(parametros),
    atual: parametros.toString(),
  };
}

export function PaginaCatalogo() {
  const navegar = useNavigate();
  const loja = useDadosLoja();
  const carregarCategorias = useCallback((sinal: AbortSignal) => listarCategorias(sinal), []);
  const taxonomia = useRecurso<CategoriaMenu[]>(carregarCategorias);
  const categorias = taxonomia.estado.tipo === "sucesso" ? taxonomia.estado.dados : null;
  const { filtros, pagina, ordem, atual } = useFiltros(categorias);
  const { busca, categoria, subcategoria, promocao } = filtros;

  // Mudar filtro ou ordem volta para a página 1 e preserva o resto (RN-48).
  const irPara = useCallback(
    (novos: FiltrosCatalogo, novaOrdem: OrdemCatalogo, novaPagina = 1, substituir = false) =>
      navegar(enderecoCatalogo(novos, novaPagina, novaOrdem), { replace: substituir }),
    [navegar],
  );

  // Endereço inválido volta ao padrão sem erro (RN-48, RN-26): reescreve na forma canônica.
  const canonico = enderecoCatalogo(filtros, pagina, ordem);
  const atualCompleto = atual ? `/catalogo?${atual}` : "/catalogo";
  useEffect(() => {
    if (canonico !== atualCompleto) navegar(canonico, { replace: true });
  }, [canonico, atualCompleto, navegar]);

  const carregarProdutos = useCallback(
    (sinal: AbortSignal) =>
      buscarProdutos({ busca, categoria, subcategoria, promocao }, pagina, ordem, sinal),
    [busca, categoria, subcategoria, promocao, pagina, ordem],
  );
  const produtos = useRecurso<PaginaProdutos>(carregarProdutos, { vazio: semResultados }, [
    busca,
    categoria,
    subcategoria,
    promocao,
    pagina,
    ordem,
  ]);
  // RF-COM-04: relê sozinho com os mesmos parâmetros, mantendo a lista na tela enquanto isso;
  // o aviso de outra aba faz o mesmo na hora (S7).
  useAtualizacaoPeriodica(produtos.atualizar, produtos.pendente, INTERVALO_ATUALIZACAO_CATALOGO_MS);
  useMudancasCatalogo("produtos", produtos.atualizar);
  useMudancasCatalogo("categorias", taxonomia.atualizar);

  // Página além do fim (ex.: link antigo) volta para a primeira, preservando os filtros;
  // também quando não há nenhum resultado (vazio com pagina > 1).
  const alemDoFim =
    (produtos.estado.tipo === "sucesso" && pagina > produtos.estado.dados.total_paginas) ||
    (produtos.estado.tipo === "vazio" && pagina > 1);
  useEffect(() => {
    if (alemDoFim) irPara({ busca, categoria, subcategoria, promocao }, ordem, 1, true);
  }, [alemDoFim, busca, categoria, subcategoria, promocao, ordem, irPara]);

  return (
    <section aria-labelledby="titulo-catalogo" className="catalogo">
      {/* Faixa de abertura do site anterior; o título da página fica acima da lista. */}
      <div className="faixa catalogo__abertura">
        <p className="sobretitulo">Cuidado, carinho e boas escolhas</p>
        <p className="catalogo__chamada" aria-hidden="true">
          Tudo para o seu melhor amigo.
        </p>
        <p className="catalogo__apoio">
          Escolha a categoria, encontre o que seu pet precisa e conte com a Dogmania pelo WhatsApp.
        </p>
      </div>
      <div className="catalogo__barra">
        <FiltrosDoCatalogo
          filtros={filtros}
          categorias={categorias}
          desatualizadas={
            taxonomia.estado.tipo === "sucesso" && Boolean(taxonomia.estado.desatualizado)
          }
          relendo={taxonomia.pendente}
          tentarDeNovo={taxonomia.atualizar}
          aoMudar={(novos) => irPara(novos, ordem)}
        />
        <SeletorOrdem ordem={ordem} aoMudar={(nova) => irPara(filtros, nova)} />
      </div>
      <h1 id="titulo-catalogo" className="catalogo__titulo">
        {busca ? `Resultados para “${busca}”` : promocao ? "Promoções" : "Catálogo"}
      </h1>
      <TelaComRecurso
        estado={comMensagemDeDisponibilidade(produtos.estado, MENSAGEM_FALHA)}
        recarregar={produtos.recarregar}
        atualizar={produtos.atualizar}
        mensagemDesatualizado={MENSAGEM_DESATUALIZADA}
        rotuloCarregando="Carregando produtos…"
        tituloVazio="Nenhum produto encontrado"
        descricaoVazio="Tente ajustar a busca ou escolher outra categoria."
        acoesFalha={<ContatoLoja loja={loja} />}
      >
        {(dados) => (
          <>
            <p className="catalogo__contagem" aria-live="polite">
              {contagem(dados.total)}
            </p>
            <ListaProdutos produtos={dados.itens} loja={loja} rotulo="Produtos" />
            <Paginacao
              filtros={filtros}
              ordem={ordem}
              pagina={dados.pagina}
              totalPaginas={dados.total_paginas}
            />
          </>
        )}
      </TelaComRecurso>
    </section>
  );
}

interface PropsFiltros {
  filtros: FiltrosCatalogo;
  categorias: CategoriaMenu[] | null;
  /** Releitura das categorias falhou: os filtros seguem com a lista anterior, com aviso (§2.8). */
  desatualizadas: boolean;
  relendo: boolean;
  tentarDeNovo: () => void;
  aoMudar: (filtros: FiltrosCatalogo) => void;
}

/** Busca + categoria + subcategoria (RN-23 a RN-26). Trocar qualquer um volta à página 1. */
function FiltrosDoCatalogo({
  filtros,
  categorias,
  desatualizadas,
  relendo,
  tentarDeNovo,
  aoMudar,
}: PropsFiltros) {
  const atual = useMemo(
    () => categorias?.find((c) => c.id === filtros.categoria) ?? null,
    [categorias, filtros.categoria],
  );

  return (
    <div className="catalogo__filtros">
      {/* A chave recria o campo quando a busca muda pelo endereço (voltar, cabeçalho). */}
      <CampoBusca key={filtros.busca ?? ""} inicial={filtros.busca ?? ""} aoBuscar={(busca) => aoMudar({ ...filtros, busca })} />
      {categorias ? (
        <div className="catalogo__selecoes">
          <label className="catalogo__selecao">
            <span className="catalogo__rotulo">Categoria</span>
            <select
              className="campo__entrada"
              value={filtros.categoria ?? ""}
              onChange={(e) =>
                aoMudar({ busca: filtros.busca, promocao: filtros.promocao, categoria: e.target.value || undefined })
              }
            >
              <option value="">Todos</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
          {atual && atual.subcategorias.length > 0 ? (
            <label className="catalogo__selecao">
              <span className="catalogo__rotulo">Subcategoria</span>
              <select
                className="campo__entrada"
                value={filtros.subcategoria ?? ""}
                onChange={(e) =>
                  aoMudar({
                    busca: filtros.busca,
                    promocao: filtros.promocao,
                    categoria: filtros.categoria,
                    subcategoria: e.target.value || undefined,
                  })
                }
              >
                <option value="">Todas</option>
                {atual.subcategorias.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
      {desatualizadas ? (
        <CategoriasDesatualizadas
          consequencia="As opções podem estar desatualizadas."
          onTentarNovamente={tentarDeNovo}
          relendo={relendo}
        />
      ) : null}
      <label className="catalogo__promocao">
        <input
          type="checkbox"
          checked={Boolean(filtros.promocao)}
          onChange={(e) => aoMudar({ ...filtros, promocao: e.target.checked || undefined })}
        />
        Só promoções
      </label>
    </div>
  );
}

function CampoBusca({ inicial, aoBuscar }: { inicial: string; aoBuscar: (busca?: string) => void }) {
  const [texto, setTexto] = useState(inicial);
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    aoBuscar(texto.trim() || undefined);
  }
  return (
    <form role="search" className="catalogo__busca" onSubmit={enviar}>
      <label htmlFor="busca-catalogo" className="catalogo__rotulo">
        Buscar no catálogo
      </label>
      <div className="catalogo__linha">
        <input
          id="busca-catalogo"
          type="search"
          className="campo__entrada"
          value={texto}
          maxLength={LIMITE_BUSCA}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button type="submit" className="botao catalogo__buscar">
          <Icone nome="busca" tamanho={19} />
          Buscar
        </button>
      </div>
    </form>
  );
}

interface PropsSeletorOrdem {
  ordem: OrdemCatalogo;
  aoMudar: (ordem: OrdemCatalogo) => void;
}

/** RN-48: mais recentes por padrão; menor preço, maior preço ou nome (A–Z). */
function SeletorOrdem({ ordem, aoMudar }: PropsSeletorOrdem) {
  return (
    <label className="catalogo__selecao catalogo__ordem">
      <span className="catalogo__rotulo">Ordenar por</span>
      <select
        className="campo__entrada"
        value={ordem}
        onChange={(e) => aoMudar(e.target.value as OrdemCatalogo)}
      >
        {ORDENS.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}

interface PropsPaginacao {
  filtros: FiltrosCatalogo;
  ordem: OrdemCatalogo;
  pagina: number;
  totalPaginas: number;
}

/** Anterior/próxima preservando os filtros no endereço (RN-48). */
function Paginacao({ filtros, ordem, pagina, totalPaginas }: PropsPaginacao) {
  if (totalPaginas <= 1) return null;
  return (
    <nav aria-label="Paginação" className="paginacao">
      {pagina > 1 ? (
        <Link className="botao botao--secundario" to={enderecoCatalogo(filtros, pagina - 1, ordem)} aria-label="Página anterior">
          Anterior
        </Link>
      ) : null}
      <span className="paginacao__atual" aria-current="page">
        Página {pagina} de {totalPaginas}
      </span>
      {pagina < totalPaginas ? (
        <Link className="botao botao--secundario" to={enderecoCatalogo(filtros, pagina + 1, ordem)} aria-label="Próxima página">
          Próxima
        </Link>
      ) : null}
    </nav>
  );
}
