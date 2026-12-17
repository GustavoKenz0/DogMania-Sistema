import { useCallback, useEffect, useMemo } from "react";
import { useLocation, useParams } from "react-router-dom";
import { ErroApi } from "../../../api/cliente";
import { Vazio } from "../../../componentes/estado/EstadosDaTela";
import { TelaComRecurso } from "../../../componentes/estado/TelaComRecurso";
import { useRecurso } from "../../../hooks/useRecurso";
import { listarCategoriasAdmin } from "../../categorias/categoriasApi";
import type { CategoriaAdmin } from "../../categorias/categoriasApi";
import { useSessaoAdmin } from "../../ContextoSessao";
import { prepararEdicao } from "./estadoFormulario";
import type { ProdutoAdmin, ProdutoEntrada } from "./estadoFormulario";
import { FormularioProduto } from "./FormularioProduto";
import type { EstadoAvisoPainel } from "./FormularioProduto";
import { editarProduto, idValido, obterProdutoAdmin } from "./produtosApi";
import { TopoSemFormulario } from "./TelaProdutoNovo";
import "./formulario.css";

type Leitura = { produto: ProdutoAdmin; categorias: CategoriaAdmin[] } | "nao_encontrado";

function NaoEncontrado() {
  return (
    <section className="produto-form">
      <TopoSemFormulario titulo="Produto não encontrado" />
      <Vazio
        titulo="Este produto não existe ou foi excluído."
        descricao="Volte ao painel para ver a lista atualizada."
      />
    </section>
  );
}

/** /dogmania-painel/produtos/:id/editar — edição de produto (F10, F13). */
export function TelaProdutoEditar() {
  const { id } = useParams();
  if (!idValido(id)) return <NaoEncontrado />;
  return <EdicaoCarregada key={id} id={id} />;
}

function EdicaoCarregada({ id }: { id: string }) {
  const { sessao, perdeuAcesso } = useSessaoAdmin();
  const local = useLocation();
  const avisoInicial = (local.state as Partial<EstadoAvisoPainel> | null)?.aviso ?? null;

  useEffect(() => {
    document.title = "Editar produto — Painel Dogmania";
  }, []);

  const carregar = useCallback(
    async (sinal: AbortSignal): Promise<Leitura> => {
      try {
        // Só o 404 do produto vira "não encontrado"; o das categorias é falha comum.
        const produto = obterProdutoAdmin(id, sinal).catch((erro: unknown) => {
          if (erro instanceof ErroApi && erro.tipo === "nao_encontrado") return "nao_encontrado" as const;
          throw erro;
        });
        const [lido, categorias] = await Promise.all([produto, listarCategoriasAdmin(sinal)]);
        return lido === "nao_encontrado" ? lido : { produto: lido, categorias };
      } catch (erro) {
        if (erro instanceof ErroApi && erro.tipo === "nao_autenticado") perdeuAcesso();
        throw erro;
      }
    },
    [id, perdeuAcesso],
  );
  const { estado, recarregar } = useRecurso(carregar);

  const gravar = useCallback(
    (corpo: ProdutoEntrada) => editarProduto(sessao.csrf_token, id, corpo),
    [sessao.csrf_token, id],
  );

  const dados = estado.tipo === "sucesso" ? estado.dados : null;
  const preparado = useMemo(
    () => (dados && dados !== "nao_encontrado" ? prepararEdicao(dados.produto, dados.categorias) : null),
    [dados],
  );

  if (dados === "nao_encontrado") return <NaoEncontrado />;
  if (dados && preparado) {
    return (
      <FormularioProduto
        operacao="edicao"
        categorias={dados.categorias}
        inicial={preparado.inicial}
        subcategoriaLegada={preparado.legada}
        gravar={gravar}
        avisoInicial={typeof avisoInicial === "string" ? avisoInicial : null}
      />
    );
  }
  return (
    <section className="produto-form">
      <TopoSemFormulario titulo="Editar produto" />
      <TelaComRecurso
        estado={estado}
        recarregar={recarregar}
        rotuloCarregando="Carregando o produto…"
        tituloVazio="Produto não encontrado."
      >
        {() => null}
      </TelaComRecurso>
    </section>
  );
}
