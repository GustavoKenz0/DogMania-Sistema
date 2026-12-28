import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CategoriasDesatualizadas } from "../componentes/estado/EstadosDaTela";
import { TelaComRecurso } from "../componentes/estado/TelaComRecurso";
import { LIMITE_BUSCA, lerFiltros, validarFiltros } from "../componentes/navegacao/filtrosCatalogo";
import type { FiltrosCatalogo } from "../componentes/navegacao/filtrosCatalogo";
import { listarCategorias } from "../componentes/navegacao/navegacaoApi";
import type { CategoriaMenu } from "../componentes/navegacao/tipos";
import { Icone } from "../componentes/icones/Icone";
import type { NomeIcone } from "../componentes/icones/Icone";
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
          ordenacao={<SeletorOrdem ordem={ordem} aoMudar={(nova) => irPara(filtros, nova)} />}
        />
      </div>
      <h1 id="titulo-catalogo" className="catalogo__titulo" tabIndex={-1}>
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
  /** Fica na mesma linha dos outros seletores. */
  ordenacao: ReactNode;
}

interface PropsSeletor {
  rotulo: string;
  icone: NomeIcone;
  valor: string;
  /** Diferente do padrão: o campo muda de fundo e de borda. */
  escolhido: boolean;
  aoMudar: (valor: string) => void;
  children: ReactNode;
}

/** Seletor nativo (teclado, leitor de tela e celular iguais aos do sistema) com o visual da loja. */
function Seletor({ rotulo, icone, valor, escolhido, aoMudar, children }: PropsSeletor) {
  return (
    <label className={`seletor${escolhido ? " seletor--escolhido" : ""}`}>
      <span className="catalogo__rotulo">{rotulo}</span>
      <span className="seletor__caixa">
        <Icone nome={icone} tamanho={18} className="seletor__icone" />
        <select className="seletor__campo" value={valor} onChange={(e) => aoMudar(e.target.value)}>
          {children}
        </select>
        <Icone nome="abaixo" tamanho={18} className="seletor__seta" />
      </span>
    </label>
  );
}

/** Busca + categoria + subcategoria (RN-23 a RN-26). Trocar qualquer um volta à página 1. */
function FiltrosDoCatalogo({
  filtros,
  categorias,
  desatualizadas,
  relendo,
  tentarDeNovo,
  aoMudar,
  ordenacao,
}: PropsFiltros) {
  const { busca, categoria, subcategoria, promocao } = filtros;
  const atual = useMemo(
    () => categorias?.find((c) => c.id === categoria) ?? null,
    [categorias, categoria],
  );
  const subAtual = atual?.subcategorias.find((s) => s.id === subcategoria);

  return (
    <>
      {/* A chave recria o campo quando a busca muda pelo endereço (voltar, cabeçalho). */}
      <CampoBusca key={busca ?? ""} inicial={busca ?? ""} aoBuscar={(nova) => aoMudar({ ...filtros, busca: nova })} />
      <div className="catalogo__selecoes">
        {categorias ? (
          <Seletor
            rotulo="Categoria"
            icone="pata"
            valor={categoria ?? ""}
            escolhido={Boolean(atual)}
            aoMudar={(id) => aoMudar({ busca, promocao, categoria: id || undefined })}
          >
            <option value="">Todos</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Seletor>
        ) : null}
        {atual && atual.subcategorias.length > 0 ? (
          <Seletor
            rotulo="Subcategoria"
            icone="etiqueta"
            valor={subcategoria ?? ""}
            escolhido={Boolean(subAtual)}
            aoMudar={(id) => aoMudar({ busca, promocao, categoria, subcategoria: id || undefined })}
          >
            <option value="">Todas</option>
            {atual.subcategorias.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </Seletor>
        ) : null}
        {ordenacao}
      </div>
      {desatualizadas ? (
        <CategoriasDesatualizadas
          consequencia="As opções podem estar desatualizadas."
          onTentarNovamente={tentarDeNovo}
          relendo={relendo}
        />
      ) : null}
      <div className="catalogo__rapidos">
        <label className="catalogo__promocao">
          <input
            type="checkbox"
            role="switch"
            checked={Boolean(promocao)}
            onChange={(e) => aoMudar({ ...filtros, promocao: e.target.checked || undefined })}
          />
          Só promoções
        </label>
        <FiltrosEscolhidos
          filtros={filtros}
          nomeCategoria={atual?.nome}
          nomeSubcategoria={subAtual?.nome}
          aoMudar={aoMudar}
        />
      </div>
    </>
  );
}

interface PropsEscolhidos {
  filtros: FiltrosCatalogo;
  nomeCategoria?: string;
  nomeSubcategoria?: string;
  aoMudar: (filtros: FiltrosCatalogo) => void;
}

/** O que está filtrando a lista agora; cada etiqueta sai com um toque. */
function FiltrosEscolhidos({ filtros, nomeCategoria, nomeSubcategoria, aoMudar }: PropsEscolhidos) {
  const { busca, promocao } = filtros;
  const etiquetas: { nome: string; semEle: FiltrosCatalogo }[] = [];
  if (busca) etiquetas.push({ nome: `“${busca}”`, semEle: { ...filtros, busca: undefined } });
  // Sem a categoria, a subcategoria também sai (RN-26).
  if (nomeCategoria) etiquetas.push({ nome: nomeCategoria, semEle: { busca, promocao } });
  if (nomeSubcategoria) etiquetas.push({ nome: nomeSubcategoria, semEle: { ...filtros, subcategoria: undefined } });
  if (etiquetas.length === 0 && !promocao) return null;

  // O botão some ao ser usado: o foco vai para o título da lista em vez de se perder (WCAG 2.4.3).
  const aplicar = (novos: FiltrosCatalogo) => {
    aoMudar(novos);
    document.getElementById("titulo-catalogo")?.focus({ preventScroll: true });
  };

  return (
    <ul className="etiquetas" aria-label="Filtros escolhidos">
      {etiquetas.map(({ nome, semEle }) => (
        <li key={nome}>
          <button type="button" className="etiqueta" aria-label={`Remover filtro: ${nome}`} onClick={() => aplicar(semEle)}>
            <span className="etiqueta__nome">{nome}</span>
            <Icone nome="fechar" tamanho={15} />
          </button>
        </li>
      ))}
      <li>
        <button type="button" className="etiquetas__limpar" onClick={() => aplicar({})}>
          Limpar filtros
        </button>
      </li>
    </ul>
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
        <Icone nome="busca" tamanho={20} className="catalogo__lupa" />
        <input
          id="busca-catalogo"
          type="search"
          className="catalogo__campo-busca"
          placeholder="Ração, coleira…"
          value={texto}
          maxLength={LIMITE_BUSCA}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button type="submit" className="botao catalogo__buscar">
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
    <Seletor
      rotulo="Ordenar por"
      icone="ordenar"
      valor={ordem}
      escolhido={ordem !== "recentes"}
      aoMudar={(valor) => aoMudar(valor as OrdemCatalogo)}
    >
      {ORDENS.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.rotulo}
        </option>
      ))}
    </Seletor>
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
