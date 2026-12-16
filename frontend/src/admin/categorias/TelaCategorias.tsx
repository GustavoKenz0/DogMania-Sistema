import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ErroApi } from "../../api/cliente";
import { TelaComRecurso } from "../../componentes/estado/TelaComRecurso";
import { useRecurso } from "../../hooks/useRecurso";
import { avisarMudancaCatalogo } from "../../sincronizacao/canalCatalogo";
import { Campo } from "../Campo";
import { useSessaoAdmin } from "../ContextoSessao";
import { desfechoDoErro } from "./acoes";
import type { FalhaAcao } from "./acoes";
import {
  NOME_MAX,
  criarCategoria,
  criarSubcategoria,
  editarSubcategoria,
  excluirCategoria,
  excluirSubcategoria,
  ligacoesDaCategoria,
  listarCategoriasAdmin,
  renomearCategoria,
  rotulosSubcategorias,
  textoQuantidade,
  validarNome,
} from "./categoriasApi";
import type { CategoriaAdmin, SubcategoriaAdmin } from "./categoriasApi";
import { ConfirmarExclusao } from "./ConfirmarExclusao";
import { FormularioSubcategoria } from "./FormularioSubcategoria";
import "./categorias.css";

/** Qual item está sendo alterado (um de cada vez). */
type Edicao =
  | { tipo: "renomear"; categoria: CategoriaAdmin }
  | { tipo: "excluir-categoria"; categoria: CategoriaAdmin }
  | { tipo: "nova-sub"; categoria: CategoriaAdmin }
  | { tipo: "editar-sub"; categoria: CategoriaAdmin; sub: SubcategoriaAdmin }
  | { tipo: "excluir-sub"; categoria: CategoriaAdmin; sub: SubcategoriaAdmin };

type Executar = <T>(
  acao: () => Promise<T>,
  sucesso: (resultado: T) => string,
) => Promise<FalhaAcao | null>;

/**
 * Gestão de categorias e subcategorias no painel (F03 · RN-10 a RN-12 · RN-37). Toda mudança
 * só aparece depois da confirmação do servidor: a lista é relida a cada gravação.
 */
export function TelaCategorias() {
  const { sessao, perdeuAcesso } = useSessaoAdmin();
  const csrf = sessao.csrf_token;
  const [aviso, setAviso] = useState<string | null>(null);
  const [erroTela, setErroTela] = useState<string | null>(null);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const refAviso = useRef<HTMLParagraphElement>(null);
  const refTitulo = useRef<HTMLHeadingElement>(null);

  // Depois de gravar, o formulário some: o foco vai para o aviso (ou o título), para o
  // teclado e o leitor de tela não ficarem perdidos no início da página.
  useEffect(() => {
    if (aviso) refAviso.current?.focus();
  }, [aviso]);
  useEffect(() => {
    if (erroTela) refTitulo.current?.focus();
  }, [erroTela]);

  useEffect(() => {
    document.title = "Categorias — Painel Dogmania";
  }, []);

  const carregar = useCallback(
    async (sinal: AbortSignal) => {
      try {
        return await listarCategoriasAdmin(sinal);
      } catch (erro) {
        if (erro instanceof ErroApi && erro.tipo === "nao_autenticado") perdeuAcesso();
        throw erro;
      }
    },
    [perdeuAcesso],
  );
  const { estado, recarregar } = useRecurso(carregar);

  const executar: Executar = useCallback(
    async (acao, sucesso) => {
      setAviso(null);
      setErroTela(null);
      try {
        const resultado = await acao();
        // RF-COM-04: só depois da confirmação do servidor; falha ou resultado incerto não avisam.
        avisarMudancaCatalogo("categorias");
        setEdicao(null);
        setAviso(sucesso(resultado));
        recarregar();
        return null;
      } catch (erro) {
        const desfecho = desfechoDoErro(erro);
        if (desfecho.tipo === "sem_acesso") {
          perdeuAcesso();
          return null;
        }
        if (desfecho.tipo === "recarregar") {
          setEdicao(null);
          setErroTela(desfecho.mensagem);
          recarregar();
          return null;
        }
        return desfecho.falha;
      }
    },
    [perdeuAcesso, recarregar],
  );

  const podeCriar = estado.tipo === "sucesso" || estado.tipo === "vazio";
  return (
    <section className="categorias" aria-labelledby="titulo-categorias">
      <div className="painel__topo">
        <h1 id="titulo-categorias" ref={refTitulo} tabIndex={-1}>
          Categorias e subcategorias
        </h1>
        <Link to="/dogmania-painel" className="botao botao--secundario">
          Voltar ao painel
        </Link>
      </div>
      <p className="categorias__explicacao">
        As mudanças valem no catálogo e no cadastro de produtos assim que forem confirmadas.
      </p>
      {aviso ? (
        <p className="aviso aviso--sucesso" role="status" tabIndex={-1} ref={refAviso}>
          {aviso}
        </p>
      ) : null}
      {erroTela ? (
        <p className="mensagem-erro" role="alert">
          {erroTela}
        </p>
      ) : null}
      {podeCriar ? (
        <NovaCategoria
          aoCriar={(nome) =>
            executar(
              () => criarCategoria(csrf, nome),
              (c) => `Categoria "${c.nome}" criada.`,
            )
          }
        />
      ) : null}
      <TelaComRecurso
        estado={estado}
        recarregar={recarregar}
        rotuloCarregando="Carregando categorias…"
        tituloVazio="Nenhuma categoria cadastrada."
        descricaoVazio="Crie a primeira categoria acima."
      >
        {(categorias) => (
          <ListaCategorias
            categorias={categorias}
            edicao={edicao}
            setEdicao={(e) => {
              setAviso(null);
              setErroTela(null);
              setEdicao(e);
            }}
            csrf={csrf}
            executar={executar}
          />
        )}
      </TelaComRecurso>
    </section>
  );
}

function NovaCategoria({ aoCriar }: { aoCriar: (nome: string) => Promise<FalhaAcao | null> }) {
  const [nome, setNome] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<FalhaAcao | null>(null);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    const erroNome = validarNome(nome, true);
    if (erroNome) {
      setFalha({ campos: { nome: erroNome } });
      return;
    }
    setEnviando(true);
    setFalha(null);
    const resultado = await aoCriar(nome);
    setEnviando(false);
    setFalha(resultado);
    if (!resultado) setNome("");
  }

  return (
    <form className="categorias__nova" aria-label="Nova categoria" onSubmit={enviar} noValidate>
      <Campo
        rotulo="Nome da nova categoria"
        value={nome}
        maxLength={NOME_MAX}
        onChange={(e) => setNome(e.target.value)}
        erro={falha?.campos.nome}
      />
      <button type="submit" className="botao" disabled={enviando}>
        {enviando ? "Criando…" : "Criar categoria"}
      </button>
      {falha?.mensagem ? (
        <p className="mensagem-erro" role="alert">
          {falha.mensagem}
        </p>
      ) : null}
    </form>
  );
}

interface PropsLista {
  categorias: CategoriaAdmin[];
  edicao: Edicao | null;
  setEdicao: (edicao: Edicao | null) => void;
  csrf: string;
  executar: Executar;
}

function ListaCategorias({ categorias, edicao, setEdicao, csrf, executar }: PropsLista) {
  const rotulos = rotulosSubcategorias(categorias);
  return (
    <div className="categorias__lista">
      {categorias.map((categoria) => (
        <CartaoCategoria
          key={categoria.id}
          categoria={categoria}
          categorias={categorias}
          rotulos={rotulos}
          edicao={edicao?.categoria.id === categoria.id ? edicao : null}
          setEdicao={setEdicao}
          csrf={csrf}
          executar={executar}
        />
      ))}
    </div>
  );
}

interface PropsCartao extends Omit<PropsLista, "edicao"> {
  categoria: CategoriaAdmin;
  rotulos: Map<string, string>;
  edicao: Edicao | null;
}

async function semResultado(falha: Promise<FalhaAcao | null>): Promise<string | null> {
  const resultado = await falha;
  return resultado ? (resultado.mensagem ?? "Não foi possível excluir.") : null;
}

function CartaoCategoria({
  categoria,
  categorias,
  rotulos,
  edicao,
  setEdicao,
  csrf,
  executar,
}: PropsCartao) {
  const idTitulo = useId();
  const fechar = () => setEdicao(null);
  const subs = edicao?.tipo === "editar-sub" || edicao?.tipo === "excluir-sub" ? edicao.sub : null;

  return (
    <section className="categorias__cartao" aria-labelledby={idTitulo}>
      <div className="categorias__cabecalho">
        <div>
          <h2 id={idTitulo}>{categoria.nome}</h2>
          <p className="categorias__quantidade">{textoQuantidade(categoria.quantidade_produtos)}</p>
        </div>
        <div className="categorias__botoes">
          <button
            type="button"
            className="botao botao--secundario"
            aria-label={`Renomear ${categoria.nome}`}
            onClick={() => setEdicao({ tipo: "renomear", categoria })}
          >
            Renomear
          </button>
          <button
            type="button"
            className="botao botao--secundario"
            aria-label={`Excluir ${categoria.nome}`}
            onClick={() => setEdicao({ tipo: "excluir-categoria", categoria })}
          >
            Excluir
          </button>
        </div>
      </div>

      {edicao?.tipo === "renomear" ? (
        <Renomear
          categoria={categoria}
          aoCancelar={fechar}
          aoSalvar={(nome) =>
            executar(
              () => renomearCategoria(csrf, categoria.id, nome),
              (c) => `Categoria renomeada para "${c.nome}".`,
            )
          }
        />
      ) : null}
      {edicao?.tipo === "excluir-categoria" ? (
        <ConfirmarExclusao
          tipo="categoria"
          nome={categoria.nome}
          quantidadeProdutos={categoria.quantidade_produtos}
          subcategorias={categoria.subcategorias.length}
          ligacoes={ligacoesDaCategoria(categoria)}
          aoCancelar={fechar}
          aoConfirmar={() =>
            semResultado(
              executar(
                () => excluirCategoria(csrf, categoria.id),
                () => `Categoria "${categoria.nome}" excluída.`,
              ),
            )
          }
        />
      ) : null}

      {categoria.subcategorias.length === 0 ? (
        <p className="campo__ajuda">Sem subcategorias.</p>
      ) : (
        <ul className="categorias__subs">
          {categoria.subcategorias.map((sub) => (
            <ItemSubcategoria
              key={sub.id}
              sub={sub}
              rotulos={rotulos}
              aoEditar={() => setEdicao({ tipo: "editar-sub", categoria, sub })}
              aoExcluir={() => setEdicao({ tipo: "excluir-sub", categoria, sub })}
            />
          ))}
        </ul>
      )}

      {edicao?.tipo === "nova-sub" || edicao?.tipo === "editar-sub" ? (
        <FormularioSubcategoria
          key={subs?.id ?? "nova"}
          categorias={categorias}
          subcategoria={subs ?? undefined}
          aoCancelar={fechar}
          aoSalvar={(nome, ligadas) =>
            executar(
              () =>
                subs
                  ? editarSubcategoria(csrf, categoria.id, subs.id, nome, ligadas)
                  : criarSubcategoria(csrf, categoria.id, nome, ligadas),
              () => "Subcategoria salva.",
            )
          }
        />
      ) : null}
      {edicao?.tipo === "excluir-sub" ? (
        <ConfirmarExclusao
          key={edicao.sub.id}
          tipo="subcategoria"
          nome={edicao.sub.nome}
          quantidadeProdutos={edicao.sub.quantidade_produtos}
          ligacoes={edicao.sub.ligadas_ids.length}
          aoCancelar={fechar}
          aoConfirmar={() =>
            semResultado(
              executar(
                () => excluirSubcategoria(csrf, categoria.id, edicao.sub.id),
                () => `Subcategoria "${edicao.sub.nome}" excluída.`,
              ),
            )
          }
        />
      ) : null}

      <button
        type="button"
        className="botao botao--secundario categorias__nova-sub"
        aria-label={`Nova subcategoria em ${categoria.nome}`}
        onClick={() => setEdicao({ tipo: "nova-sub", categoria })}
      >
        Nova subcategoria
      </button>
    </section>
  );
}

interface PropsItem {
  sub: SubcategoriaAdmin;
  rotulos: Map<string, string>;
  aoEditar: () => void;
  aoExcluir: () => void;
}

function ItemSubcategoria({ sub, rotulos, aoEditar, aoExcluir }: PropsItem) {
  const idNome = useId();
  const ligadas = sub.ligadas_ids.map((id) => rotulos.get(id)).filter(Boolean);
  return (
    <li className="categorias__sub" aria-labelledby={idNome}>
      <div>
        <span id={idNome} className="categorias__sub-nome">
          {sub.nome}
        </span>{" "}
        <span className="categorias__quantidade">({textoQuantidade(sub.quantidade_produtos)})</span>
        {ligadas.length > 0 ? (
          <p className="categorias__ligadas">Também aparece em: {ligadas.join("; ")}</p>
        ) : null}
      </div>
      <div className="categorias__botoes">
        <button
          type="button"
          className="botao botao--secundario"
          aria-label={`Editar ${sub.nome}`}
          onClick={aoEditar}
        >
          Editar
        </button>
        <button
          type="button"
          className="botao botao--secundario"
          aria-label={`Excluir ${sub.nome}`}
          onClick={aoExcluir}
        >
          Excluir
        </button>
      </div>
    </li>
  );
}

interface PropsRenomear {
  categoria: CategoriaAdmin;
  aoSalvar: (nome: string) => Promise<FalhaAcao | null>;
  aoCancelar: () => void;
}

function Renomear({ categoria, aoSalvar, aoCancelar }: PropsRenomear) {
  const [nome, setNome] = useState(categoria.nome);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<FalhaAcao | null>(null);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    const erroNome = validarNome(nome, true);
    if (erroNome) {
      setFalha({ campos: { nome: erroNome } });
      return;
    }
    setEnviando(true);
    setFalha(null);
    const resultado = await aoSalvar(nome);
    setEnviando(false);
    setFalha(resultado);
  }

  return (
    <form
      className="categorias__formulario"
      aria-label="Renomear categoria"
      onSubmit={enviar}
      noValidate
    >
      <Campo
        rotulo={`Novo nome de ${categoria.nome}`}
        value={nome}
        maxLength={NOME_MAX}
        onChange={(e) => setNome(e.target.value)}
        erro={falha?.campos.nome}
        autoFocus
      />
      <p className="campo__ajuda">Os produtos da categoria passam a mostrar o novo nome.</p>
      {falha?.mensagem ? (
        <p className="mensagem-erro" role="alert">
          {falha.mensagem}
        </p>
      ) : null}
      <div className="categorias__botoes">
        <button type="submit" className="botao" disabled={enviando}>
          {enviando ? "Salvando…" : "Salvar nome"}
        </button>
        <button
          type="button"
          className="botao botao--secundario"
          onClick={aoCancelar}
          disabled={enviando}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
