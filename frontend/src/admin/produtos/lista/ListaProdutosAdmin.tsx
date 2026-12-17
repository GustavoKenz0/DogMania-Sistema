import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ErroApi } from "../../../api/cliente";
import { Vazio } from "../../../componentes/estado/EstadosDaTela";
import { TelaComRecurso } from "../../../componentes/estado/TelaComRecurso";
import { useRecurso } from "../../../hooks/useRecurso";
import type { EstadoRecurso } from "../../../hooks/useRecurso";
import { avisarMudancaCatalogo } from "../../../sincronizacao/canalCatalogo";
import { useMudancasCatalogo } from "../../../sincronizacao/useMudancasCatalogo";
import { useSessaoAdmin } from "../../ContextoSessao";
import { desfechoDoErro, sucessoDisponibilidade } from "./acoes";
import type { Verbo } from "./acoes";
import { ItemProdutoAdmin } from "./ItemProdutoAdmin";
import type { SituacaoItem } from "./ItemProdutoAdmin";
import {
  BUSCA_MAX,
  ROTULO_DISPONIBILIDADE,
  alterarDisponibilidade,
  enderecoDosFiltros,
  excluirProduto,
  lerFiltros,
  listarProdutosAdmin,
} from "./produtosAdminApi";
import type {
  FiltroDisponibilidade,
  FiltrosLista,
  PaginaProdutosAdmin,
  ProdutoAdmin,
} from "./produtosAdminApi";
import "./lista.css";

const ROTA_PAINEL = "/dogmania-painel";
const ROTA_NOVO = "/dogmania-painel/produtos/novo";

/** Abas da lista: as três de disponibilidade (RN-36) e "Em promoção" (RN-13a, ADR-007). */
const ABAS: {
  chave: keyof PaginaProdutosAdmin["contagem"];
  rotulo: string;
  disponibilidade: FiltroDisponibilidade;
  promocao: boolean;
}[] = [
  { chave: "todos", rotulo: "Todos", disponibilidade: "todos", promocao: false },
  { chave: "a_venda", rotulo: ROTULO_DISPONIBILIDADE.a_venda, disponibilidade: "a_venda", promocao: false },
  { chave: "sem_estoque", rotulo: ROTULO_DISPONIBILIDADE.sem_estoque, disponibilidade: "sem_estoque", promocao: false },
  { chave: "promocao", rotulo: "Em promoção", disponibilidade: "todos", promocao: true },
];

interface Mensagem {
  tipo: "sucesso" | "erro";
  texto: string;
  /** Leva o foco até a mensagem (só se o foco estava na lista, na confirmação ou em lugar nenhum). */
  focar: boolean;
  /** Filtros em que a mensagem nasceu: trocar de página ou de filtro a esconde. */
  chave: string;
}

/** Escrita pendente: só uma por vez em toda a lista. */
interface Ocupado {
  id: string;
  situacao: "salvando" | "excluindo";
}

function enderecoDoPainel(filtros: FiltrosLista) {
  const busca = enderecoDosFiltros(filtros).toString();
  return { pathname: ROTA_PAINEL, search: busca ? `?${busca}` : "" };
}

/** Aviso deixado pelo formulário de produto (Lote 2B, `EstadoAvisoPainel`) ao voltar ao painel. */
function avisoDaNavegacao(estado: unknown): string | null {
  if (typeof estado !== "object" || estado === null) return null;
  const { aviso } = estado as { aviso?: unknown };
  return typeof aviso === "string" && aviso.trim() ? aviso : null;
}

/**
 * Lista administrativa de produtos (F08 · RN-36 · RF-ADM-04/05) com a troca de estado (F11) e a
 * exclusão definitiva (F12). Busca, filtro e página ficam no endereço; toda mudança só aparece
 * depois da confirmação do servidor, e a lista é relida em seguida (RN-37). Uma escrita por vez:
 * enquanto uma está pendente, as outras escritas, a busca, o filtro e a paginação ficam travados.
 */
export function ListaProdutosAdmin() {
  const { sessao, perdeuAcesso } = useSessaoAdmin();
  const csrf = sessao.csrf_token;
  const [parametros, setParametros] = useSearchParams();
  const local = useLocation();
  const navegar = useNavigate();
  const filtros = lerFiltros(parametros);
  const chave = enderecoDosFiltros(filtros).toString();
  const idTitulo = useId();

  const [mensagem, setMensagem] = useState<Mensagem | null>(() => {
    const aviso = avisoDaNavegacao(local.state);
    return aviso ? { tipo: "sucesso", texto: aviso, focar: true, chave } : null;
  });
  const [ocupado, setOcupado] = useState<Ocupado | null>(null);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  // Exclusão confirmada pelo servidor (204): o item sai na hora, sem esperar a releitura.
  const [excluidos, setExcluidos] = useState<ReadonlySet<string>>(() => new Set());
  const trava = useRef(false);
  const proprioAviso = useRef(false);
  const refMensagem = useRef<HTMLParagraphElement>(null);
  const refResultados = useRef<HTMLDivElement>(null);

  // O aviso do formulário vale uma vez: sai da entrada do histórico para não voltar ao recarregar.
  useEffect(() => {
    if (avisoDaNavegacao(local.state)) {
      navegar({ pathname: local.pathname, search: local.search }, { replace: true, state: null });
    }
  }, [local, navegar]);

  useEffect(() => {
    if (mensagem?.focar) refMensagem.current?.focus();
  }, [mensagem]);

  const carregar = useCallback(
    async (sinal: AbortSignal) => {
      try {
        return await listarProdutosAdmin(lerFiltros(new URLSearchParams(chave)), sinal);
      } catch (erro) {
        if (erro instanceof ErroApi && erro.tipo === "nao_autenticado") perdeuAcesso();
        throw erro;
      }
    },
    [chave, perdeuAcesso],
  );
  // A lista vazia é desenhada aqui (com as contagens), não pelo estado genérico de vazio.
  const { estado, recarregar } = useRecurso(carregar, { vazio: () => false }, [chave]);
  // RF-COM-04: outra aba (ou o cadastro) confirmou uma gravação. O aviso que esta própria
  // lista emite é ignorado: ela já relê com `recarregar()` (uma leitura só).
  useMudancasCatalogo("produtos", () => {
    if (!proprioAviso.current) recarregar();
  });

  // Releitura com dados anteriores: a lista e as contagens continuam visíveis, com aria-busy.
  const [ultimo, setUltimo] = useState<PaginaProdutosAdmin | null>(null);
  if (estado.tipo === "sucesso" && estado.dados !== ultimo) setUltimo(estado.dados);
  const atualizando = estado.tipo === "carregando" && ultimo !== null;
  const base: EstadoRecurso<PaginaProdutosAdmin> =
    atualizando && ultimo ? { tipo: "sucesso", dados: ultimo } : estado;
  const exibido: EstadoRecurso<PaginaProdutosAdmin> =
    base.tipo === "sucesso" && excluidos.size > 0
      ? { ...base, dados: { ...base.dados, itens: base.dados.itens.filter((p) => !excluidos.has(p.id)) } }
      : base;

  function focoNaLista(): boolean {
    const ativo = document.activeElement;
    return !ativo || ativo === document.body || Boolean(refResultados.current?.contains(ativo));
  }

  function irPara(novos: FiltrosLista) {
    if (trava.current) return;
    setMensagem(null);
    setConfirmando(null);
    setParametros(enderecoDosFiltros(novos));
  }

  async function executar(
    alvo: Ocupado,
    acao: () => Promise<unknown>,
    verbo: Verbo,
    textoSucesso: string,
  ): Promise<void> {
    if (trava.current) return;
    trava.current = true;
    setOcupado(alvo);
    setMensagem(null);
    const exclusao = alvo.situacao === "excluindo";
    try {
      await acao();
      // Só depois da confirmação do servidor; falha ou resultado incerto não avisam.
      proprioAviso.current = true;
      try {
        avisarMudancaCatalogo("produtos");
      } finally {
        proprioAviso.current = false;
      }
      setConfirmando(null);
      if (exclusao) setExcluidos((anteriores) => new Set(anteriores).add(alvo.id));
      setMensagem({ tipo: "sucesso", texto: textoSucesso, focar: focoNaLista(), chave });
      recarregar();
    } catch (erro) {
      const desfecho = desfechoDoErro(erro, verbo);
      if (desfecho.tipo === "sem_acesso") {
        perdeuAcesso();
        return;
      }
      if (exclusao) setConfirmando(null);
      const recarrega = desfecho.tipo === "recarregar";
      // Troca recusada: o foco fica no botão. Nos outros casos o item ou a confirmação somem.
      const focar = (recarrega || exclusao) && focoNaLista();
      setMensagem({ tipo: "erro", texto: desfecho.mensagem, focar, chave });
      if (recarrega) recarregar();
    } finally {
      trava.current = false;
      setOcupado(null);
    }
  }

  function trocarDisponibilidade(produto: ProdutoAdmin) {
    const nova = produto.disponibilidade === "a_venda" ? "sem_estoque" : "a_venda";
    setConfirmando(null);
    void executar(
      { id: produto.id, situacao: "salvando" },
      () => alterarDisponibilidade(csrf, produto.id, nova),
      "salvar",
      sucessoDisponibilidade(produto.nome, nova),
    );
  }

  function excluir(produto: ProdutoAdmin) {
    void executar(
      { id: produto.id, situacao: "excluindo" },
      () => excluirProduto(csrf, produto.id),
      "excluir",
      `Produto ${produto.nome} excluído definitivamente.`,
    );
  }

  function situacaoDo(id: string): SituacaoItem {
    // Dados mantidos durante a releitura (outro filtro ou estado antigo): sem ações até a resposta.
    if (!ocupado) return atualizando ? "travado" : "livre";
    return ocupado.id === id ? ocupado.situacao : "travado";
  }

  const travado = ocupado !== null;
  const mensagemVisivel = mensagem?.chave === chave ? mensagem : null;
  const contagem = exibido.tipo === "sucesso" ? exibido.dados.contagem : null;
  const textoStatus = atualizando
    ? "Atualizando a lista…"
    : exibido.tipo === "sucesso"
      ? textoTotal(exibido.dados)
      : "";
  return (
    <section className="lista-produtos" aria-labelledby={idTitulo}>
      <h2 id={idTitulo}>Produtos</h2>
      <FormularioBusca
        key={filtros.busca}
        busca={filtros.busca}
        desabilitado={travado}
        aoBuscar={(busca) => irPara({ ...filtros, busca, pagina: 1 })}
      />
      <div
        className="lista-produtos__filtro"
        role="group"
        aria-label="Filtrar produtos"
      >
        {ABAS.map((aba) => (
          <button
            key={aba.chave}
            type="button"
            className="botao botao--secundario"
            aria-pressed={
              filtros.disponibilidade === aba.disponibilidade && Boolean(filtros.promocao) === aba.promocao
            }
            disabled={travado}
            onClick={() =>
              irPara({ ...filtros, disponibilidade: aba.disponibilidade, promocao: aba.promocao, pagina: 1 })
            }
          >
            {aba.rotulo}
            {contagem ? ` (${contagem[aba.chave]})` : null}
          </button>
        ))}
      </div>
      <div ref={refResultados} className="lista-produtos__resultados" aria-busy={atualizando}>
        {mensagemVisivel ? (
          <p
            ref={refMensagem}
            tabIndex={-1}
            className={mensagemVisivel.tipo === "sucesso" ? "aviso aviso--sucesso" : "mensagem-erro"}
            role={mensagemVisivel.tipo === "sucesso" ? "status" : "alert"}
          >
            {mensagemVisivel.texto}
          </p>
        ) : null}
        {/* Contêiner estável: o leitor de tela ouve o total a cada busca ou filtro (WCAG 4.1.3). */}
        <p className="lista-produtos__total" role="status">
          {textoStatus}
        </p>
        <TelaComRecurso
          estado={exibido}
          recarregar={recarregar}
          rotuloCarregando="Carregando produtos…"
          tituloVazio="Nenhum produto encontrado."
        >
          {(dados) =>
            dados.itens.length === 0 ? (
              <ListaVazia
                dados={dados}
                filtros={filtros}
                desabilitado={travado}
                aoLimpar={() => irPara({ busca: "", disponibilidade: "todos", pagina: 1, promocao: false })}
              />
            ) : (
              <>
                <ul className="lista-produtos__lista" aria-label="Produtos">
                  {dados.itens.map((produto) => (
                    <ItemProdutoAdmin
                      key={produto.id}
                      produto={produto}
                      situacao={situacaoDo(produto.id)}
                      confirmandoExclusao={confirmando === produto.id}
                      aoTrocarDisponibilidade={() => trocarDisponibilidade(produto)}
                      aoPedirExclusao={() => {
                        if (trava.current) return;
                        setMensagem(null);
                        setConfirmando(produto.id);
                      }}
                      aoCancelarExclusao={() => setConfirmando(null)}
                      aoConfirmarExclusao={() => excluir(produto)}
                    />
                  ))}
                </ul>
                <Paginacao dados={dados} filtros={filtros} desabilitado={travado} />
              </>
            )
          }
        </TelaComRecurso>
      </div>
    </section>
  );
}

function textoTotal(dados: PaginaProdutosAdmin): string {
  return dados.total === 1 ? "1 produto encontrado." : `${dados.total} produtos encontrados.`;
}

interface PropsBusca {
  busca: string;
  desabilitado: boolean;
  aoBuscar: (busca: string) => void;
}

function FormularioBusca({ busca, desabilitado, aoBuscar }: PropsBusca) {
  const [texto, setTexto] = useState(busca);
  const idCampo = useId();

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (desabilitado) return;
    aoBuscar(texto.trim().slice(0, BUSCA_MAX));
  }

  return (
    <form
      role="search"
      aria-label="Busca no cadastro de produtos"
      className="lista-produtos__busca"
      onSubmit={enviar}
    >
      <label className="campo__rotulo" htmlFor={idCampo}>
        Buscar por nome ou categoria
      </label>
      <div className="campo__linha">
        <input
          id={idCampo}
          type="search"
          className="campo__entrada"
          value={texto}
          maxLength={BUSCA_MAX}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button type="submit" className="botao" disabled={desabilitado}>
          Buscar produtos
        </button>
      </div>
    </form>
  );
}

interface PropsVazia {
  dados: PaginaProdutosAdmin;
  filtros: FiltrosLista;
  desabilitado: boolean;
  aoLimpar: () => void;
}

function ListaVazia({ dados, filtros, desabilitado, aoLimpar }: PropsVazia) {
  if (filtros.pagina > 1 && dados.total_paginas >= 1 && filtros.pagina > dados.total_paginas) {
    return (
      <div className="lista-produtos__vazio">
        <Vazio titulo="Esta página não tem mais produtos." />
        <Link className="botao" to={enderecoDoPainel({ ...filtros, pagina: dados.total_paginas })}>
          Ir para a última página
        </Link>
      </div>
    );
  }
  const semFiltro = !filtros.busca && filtros.disponibilidade === "todos" && !filtros.promocao;
  if (semFiltro && dados.contagem.todos === 0) {
    return (
      <div className="lista-produtos__vazio">
        <Vazio
          titulo="Nenhum produto cadastrado ainda."
          descricao="Os produtos cadastrados aparecem aqui, À venda ou Sem estoque."
        />
        <Link className="botao" to={ROTA_NOVO}>
          Cadastrar o primeiro produto
        </Link>
      </div>
    );
  }
  return (
    <div className="lista-produtos__vazio">
      <Vazio titulo="Nenhum produto encontrado com esta busca e filtro." />
      <button
        type="button"
        className="botao botao--secundario"
        onClick={aoLimpar}
        disabled={desabilitado}
      >
        Limpar busca e filtro
      </button>
    </div>
  );
}

interface PropsPaginacao {
  dados: PaginaProdutosAdmin;
  filtros: FiltrosLista;
  desabilitado: boolean;
}

function Paginacao({ dados, filtros, desabilitado }: PropsPaginacao) {
  if (dados.total_paginas <= 1) return null;
  const atual = dados.pagina;
  // Durante uma escrita, só o texto: trocar de página esconderia o resultado dela.
  const mostrarLinks = !desabilitado;
  return (
    <nav className="lista-produtos__paginas" aria-label="Páginas da lista">
      {mostrarLinks && atual > 1 ? (
        <Link
          className="botao botao--secundario"
          to={enderecoDoPainel({ ...filtros, pagina: atual - 1 })}
        >
          Página anterior
        </Link>
      ) : null}
      <span>
        Página {atual} de {dados.total_paginas}
      </span>
      {mostrarLinks && atual < dados.total_paginas ? (
        <Link
          className="botao botao--secundario"
          to={enderecoDoPainel({ ...filtros, pagina: atual + 1 })}
        >
          Próxima página
        </Link>
      ) : null}
    </nav>
  );
}
