import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { avisarMudancaCatalogo } from "../../../sincronizacao/canalCatalogo";
import type { CategoriaAdmin } from "../../categorias/categoriasApi";
import { useSessaoAdmin } from "../../ContextoSessao";
import { CampoFotos } from "./CampoFotos";
import { CampoRotulado } from "./CampoRotulado";
import { ConfirmarSaida } from "./ConfirmarSaida";
import { desfechoDaGravacao, MENSAGEM_NAO_EXISTE } from "./desfecho";
import type { Operacao } from "./desfecho";
import {
  CAMPOS_PRODUTO,
  divergeDoEnviado,
  houveAlteracao,
  montarCorpo,
  validarFormulario,
} from "./estadoFormulario";
import type {
  CampoProduto,
  ErrosCampos,
  FotosFormulario,
  ProdutoAdmin,
  ProdutoEntrada,
  ValoresProduto,
} from "./estadoFormulario";
import { comprimento, formatarReais, LIMITES, normalizarPreco } from "./validacao";

export const CAMINHO_PAINEL = "/dogmania-painel";

export const MENSAGEM_JA_CADASTRADO =
  "O produto já tinha sido cadastrado na tentativa anterior com outros dados; confira e salve.";

/** Estado levado ao painel depois de gravar (o painel do Lote 2A mostra `aviso`). */
export interface EstadoAvisoPainel {
  aviso: string;
}

interface Props {
  operacao: Operacao;
  categorias: CategoriaAdmin[];
  inicial: ValoresProduto;
  /** Só na edição: subcategoria histórica que não está mais nas opções (RN-11). */
  subcategoriaLegada?: string | null;
  gravar: (corpo: ProdutoEntrada) => Promise<ProdutoAdmin | undefined>;
  /** Aviso trazido de outra tela (ex.: cadastro que já existia, B2). */
  avisoInicial?: string | null;
}

const TITULO: Record<Operacao, string> = { cadastro: "Novo produto", edicao: "Editar produto" };
const BOTAO: Record<Operacao, [string, string]> = {
  cadastro: ["Cadastrar produto", "Cadastrando…"],
  edicao: ["Salvar alterações", "Salvando…"],
};

function avisoDeSucesso(operacao: Operacao, nome: string): string {
  return operacao === "cadastro" ? `Produto "${nome}" cadastrado.` : `Alterações em "${nome}" salvas.`;
}

/**
 * Formulário de produto (F09 cadastro, F10 edição, F13 imagem). Valida na tela como o servidor,
 * envia uma vez por clique e só mostra o resultado depois da confirmação (RN-15, RN-16, RN-37).
 */
export function FormularioProduto({
  operacao,
  categorias,
  inicial,
  subcategoriaLegada,
  gravar,
  avisoInicial,
}: Props) {
  const { perdeuAcesso } = useSessaoAdmin();
  const navegar = useNavigate();
  const base = useId();
  const idCampo = (campo: string) => `${base}-${campo}`;
  const [valores, setValores] = useState<ValoresProduto>(inicial);
  const [erros, setErros] = useState<ErrosCampos>({});
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [naoExiste, setNaoExiste] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [confirmandoSaida, setConfirmandoSaida] = useState<"topo" | "rodape" | null>(null);
  const enviandoAgora = useRef(false);
  const refMensagem = useRef<HTMLDivElement>(null);
  const refAviso = useRef<HTMLParagraphElement>(null);
  const refVoltar = useRef<HTMLButtonElement>(null);
  const refCancelar = useRef<HTMLButtonElement>(null);

  const ordenadas = useMemo(() => [...categorias].sort((a, b) => a.ordem - b.ordem), [categorias]);
  const categoria = ordenadas.find((c) => c.id === valores.categoriaId);
  const subEscolhida = categoria?.subcategorias.find((s) => s.id === valores.subcategoriaId);
  const alterado = houveAlteracao(inicial, valores);

  // Fechar ou recarregar a aba com alterações pede a confirmação do navegador.
  useEffect(() => {
    if (!alterado) return;
    const avisar = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [alterado]);

  useEffect(() => {
    if (mensagem || naoExiste) refMensagem.current?.focus();
  }, [mensagem, naoExiste]);

  useEffect(() => {
    if (avisoInicial) refAviso.current?.focus();
  }, [avisoInicial]);

  /** Fecha a confirmação e devolve o foco ao botão que a abriu (WCAG 2.4.3). */
  function continuarEditando() {
    const origem = confirmandoSaida === "topo" ? refVoltar : refCancelar;
    setConfirmandoSaida(null);
    origem.current?.focus();
  }

  const mudar = <K extends keyof ValoresProduto>(campo: K, valor: ValoresProduto[K]) =>
    setValores((v) => ({ ...v, [campo]: valor }));

  const mudarImagem = useCallback(
    (atualizar: (anterior: FotosFormulario) => FotosFormulario) => {
      setValores((v) => ({ ...v, imagem: atualizar(v.imagem) }));
      // "Aguarde o envio" não pode continuar na tela depois que as fotos mudaram.
      setErros((e) => (e.imagem ? { ...e, imagem: undefined } : e));
    },
    [],
  );

  function focarPrimeiroErro(encontrados: ErrosCampos) {
    const primeiro = CAMPOS_PRODUTO.find((c) => encontrados[c]);
    if (!primeiro) return;
    const alvo = primeiro === "imagem" ? (valores.imagem.urlDigitada.trim() ? "imagem-url" : "imagem-arquivo") : primeiro;
    document.getElementById(idCampo(alvo))?.focus();
  }

  function sair() {
    if (alterado) setConfirmandoSaida("rodape");
    else navegar(CAMINHO_PAINEL);
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (enviandoAgora.current) return; // duplo clique: um único envio
    const encontrados = validarFormulario(valores, categorias);
    setErros(encontrados);
    setMensagem(null);
    if (Object.keys(encontrados).length > 0) {
      focarPrimeiroErro(encontrados);
      return;
    }
    enviandoAgora.current = true;
    setEnviando(true);
    const corpo = montarCorpo(valores);
    let recusados: ErrosCampos | null = null;
    try {
      const gravado = await gravar(corpo);
      // RF-COM-04: só depois da confirmação do servidor.
      avisarMudancaCatalogo("produtos");
      if (operacao === "cadastro" && gravado && divergeDoEnviado(gravado, corpo)) {
        // B2: a mesma chave devolveu o produto de uma tentativa anterior com outros dados.
        const estado: EstadoAvisoPainel = { aviso: MENSAGEM_JA_CADASTRADO };
        navegar(`${CAMINHO_PAINEL}/produtos/${encodeURIComponent(gravado.id)}/editar`, { state: estado });
        return;
      }
      const estado: EstadoAvisoPainel = { aviso: avisoDeSucesso(operacao, gravado?.nome ?? corpo.nome) };
      navegar(CAMINHO_PAINEL, { state: estado });
    } catch (falha) {
      const desfecho = desfechoDaGravacao(falha, operacao);
      if (desfecho.tipo === "sem_acesso") {
        perdeuAcesso();
        return;
      }
      if (desfecho.tipo === "nao_existe") {
        setNaoExiste(true);
      } else {
        setErros(desfecho.campos);
        setMensagem(desfecho.mensagem ?? null);
        if (!desfecho.mensagem) recusados = desfecho.campos;
      }
    } finally {
      enviandoAgora.current = false;
      // O campo das fotos fica desabilitado durante o envio: o foco só pega depois de liberado.
      flushSync(() => setEnviando(false));
      if (recusados) focarPrimeiroErro(recusados);
    }
  }

  const erro = (campo: CampoProduto) => erros[campo];
  const [rotuloBotao, rotuloEnviando] = BOTAO[operacao];
  const temLegada = operacao === "edicao" && Boolean(subcategoriaLegada);
  // ADR-007: trocar a categoria faz a subcategoria antiga deixar de valer.
  const legadaAtiva = temLegada && valores.categoriaId === inicial.categoriaId;
  const legadaPerdida = temLegada && !legadaAtiva;
  const precoLido = normalizarPreco(valores.preco);

  return (
    <section className="produto-form" aria-labelledby={idCampo("titulo")}>
      <div className="painel__topo">
        <h1 id={idCampo("titulo")}>{TITULO[operacao]}</h1>
        <button
          ref={refVoltar}
          type="button"
          className="botao botao--secundario"
          onClick={() => (alterado ? setConfirmandoSaida("topo") : navegar(CAMINHO_PAINEL))}
        >
          Voltar ao painel
        </button>
      </div>
      {confirmandoSaida === "topo" ? (
        <ConfirmarSaida aoDescartar={() => navegar(CAMINHO_PAINEL)} aoContinuar={continuarEditando} />
      ) : null}

      {avisoInicial ? (
        <p className="aviso" role="status" tabIndex={-1} ref={refAviso}>
          {avisoInicial}
        </p>
      ) : null}
      <form className="formulario produto-form__campos" onSubmit={enviar} noValidate aria-busy={enviando}>
        <p className="campo__ajuda">Todos os campos são obrigatórios, exceto os marcados como opcionais.</p>
        <CampoRotulado id={idCampo("nome")} rotulo="Nome do produto" erro={erro("nome")}>
          {(a) => (
            <input
              {...a}
              className="campo__entrada"
              autoComplete="off"
              value={valores.nome}
              onChange={(e) => mudar("nome", e.target.value)}
            />
          )}
        </CampoRotulado>

        <CampoRotulado
          id={idCampo("descricao")}
          rotulo="Descrição"
          erro={erro("descricao")}
          ajuda={`${comprimento(valores.descricao.trim()).toLocaleString("pt-BR")} de ${LIMITES.descricaoMax.toLocaleString("pt-BR")} caracteres`}
        >
          {(a) => (
            <textarea
              {...a}
              className="campo__entrada produto-form__descricao"
              rows={6}
              value={valores.descricao}
              onChange={(e) => mudar("descricao", e.target.value)}
            />
          )}
        </CampoRotulado>

        <CampoRotulado
          id={idCampo("preco")}
          rotulo="Preço (R$)"
          erro={erro("preco")}
          ajuda={
            precoLido.ok
              ? `Será salvo como ${formatarReais(precoLido.valor)}. Até duas casas decimais; máximo R$ 500.000,00.`
              : "Ex.: 199,90. Até duas casas decimais; máximo R$ 500.000,00."
          }
        >
          {(a) => (
            <input
              {...a}
              className="campo__entrada produto-form__preco"
              inputMode="decimal"
              autoComplete="off"
              value={valores.preco}
              onChange={(e) => mudar("preco", e.target.value)}
            />
          )}
        </CampoRotulado>

        <CampoRotulado id={idCampo("categoria_id")} rotulo="Categoria" erro={erro("categoria_id")}>
          {(a) => (
            <select
              {...a}
              className="campo__entrada"
              value={valores.categoriaId}
              onChange={(e) => {
                const categoriaId = e.target.value;
                // RN-11: trocar a categoria limpa a subcategoria escolhida.
                setValores((v) => ({ ...v, categoriaId, subcategoriaId: "" }));
              }}
            >
              <option value="">Escolha a categoria</option>
              {ordenadas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          )}
        </CampoRotulado>

        <CampoRotulado
          id={idCampo("subcategoria_id")}
          rotulo="Subcategoria (opcional)"
          erro={erro("subcategoria_id")}
          ajuda={
            legadaPerdida
              ? `A subcategoria antiga (${subcategoriaLegada}) deixa de valer com a troca de categoria.`
              : legadaAtiva
              ? subEscolhida
                ? `A subcategoria antiga (${subcategoriaLegada}) será substituída por ${subEscolhida.nome} ao salvar.`
                : `Subcategoria antiga: ${subcategoriaLegada}. Ela não está mais entre as opções e fica mantida até você escolher outra.`
              : categoria
                ? undefined
                : "Escolha a categoria para ver as subcategorias."
          }
        >
          {(a) => (
            <select
              {...a}
              className="campo__entrada"
              value={valores.subcategoriaId}
              disabled={!categoria}
              onChange={(e) => mudar("subcategoriaId", e.target.value)}
            >
              <option value="">{legadaAtiva ? `Manter a antiga (${subcategoriaLegada})` : "Sem subcategoria"}</option>
              {categoria?.subcategorias.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </select>
          )}
        </CampoRotulado>

        <CampoRotulado
          id={idCampo("selo")}
          rotulo="Selo (opcional)"
          erro={erro("selo")}
          ajuda={`Texto curto de destaque, até ${LIMITES.seloMax} caracteres. Não muda o preço.`}
        >
          {(a) => (
            <input
              {...a}
              className="campo__entrada"
              autoComplete="off"
              value={valores.selo}
              onChange={(e) => mudar("selo", e.target.value)}
            />
          )}
        </CampoRotulado>

        {operacao === "cadastro" ? (
          <fieldset
            className="produto-form__estado"
            aria-describedby={erro("disponibilidade") ? idCampo("disponibilidade-erro") : undefined}
          >
            <legend className="campo__rotulo">Estado ao cadastrar</legend>
            {(
              [
                ["a_venda", "À venda"],
                ["sem_estoque", "Sem estoque"],
              ] as const
            ).map(([valor, rotulo], i) => (
              <label key={valor} className="produto-form__opcao">
                <input
                  id={i === 0 ? idCampo("disponibilidade") : undefined}
                  type="radio"
                  name={idCampo("disponibilidade")}
                  checked={valores.disponibilidade === valor}
                  onChange={() => mudar("disponibilidade", valor)}
                />
                {rotulo}
              </label>
            ))}
            {erro("disponibilidade") ? (
              <p id={idCampo("disponibilidade-erro")} className="campo__erro">
                {erro("disponibilidade")}
              </p>
            ) : null}
          </fieldset>
        ) : null}

        <CampoFotos
          idArquivo={idCampo("imagem-arquivo")}
          idUrl={idCampo("imagem-url")}
          valor={valores.imagem}
          aoMudar={mudarImagem}
          erro={erro("imagem")}
          desabilitado={enviando}
        />

        <div ref={refMensagem} tabIndex={-1} className="produto-form__mensagem">
          {naoExiste ? (
            <div className="mensagem-erro" role="alert">
              <p>{MENSAGEM_NAO_EXISTE}</p>
              <Link to={CAMINHO_PAINEL}>Voltar ao painel</Link>
            </div>
          ) : mensagem ? (
            <p className="mensagem-erro" role="alert">
              {mensagem}
            </p>
          ) : null}
        </div>

        <div className="produto-form__botoes">
          <button type="submit" className="botao" disabled={enviando || naoExiste}>
            {enviando ? rotuloEnviando : rotuloBotao}
          </button>
          <button
            ref={refCancelar}
            type="button"
            className="botao botao--secundario"
            onClick={sair}
            disabled={enviando}
          >
            Cancelar
          </button>
        </div>
        {confirmandoSaida === "rodape" ? (
          <ConfirmarSaida aoDescartar={() => navegar(CAMINHO_PAINEL)} aoContinuar={continuarEditando} />
        ) : null}
      </form>
    </section>
  );
}
