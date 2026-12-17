import { useCallback, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { ErroApi } from "../../../api/cliente";
import { TelaComRecurso } from "../../../componentes/estado/TelaComRecurso";
import { useRecurso } from "../../../hooks/useRecurso";
import { listarCategoriasAdmin } from "../../categorias/categoriasApi";
import { useSessaoAdmin } from "../../ContextoSessao";
import { valoresIniciais } from "./estadoFormulario";
import type { ProdutoEntrada } from "./estadoFormulario";
import { CAMINHO_PAINEL, FormularioProduto } from "./FormularioProduto";
import { cadastrarProduto, novaChaveIdempotencia } from "./produtosApi";
import "./formulario.css";

/** Cabeçalho das telas sem formulário (carregando, falha, não encontrado). */
export function TopoSemFormulario({ titulo }: { titulo: string }) {
  return (
    <div className="painel__topo">
      <h1>{titulo}</h1>
      <Link to={CAMINHO_PAINEL} className="botao botao--secundario">
        Voltar ao painel
      </Link>
    </div>
  );
}

/** /dogmania-painel/produtos/novo — cadastro de produto (F09, F13). */
export function TelaProdutoNovo() {
  const { sessao, perdeuAcesso } = useSessaoAdmin();
  // RNF-21: uma chave por tentativa de cadastro (esta tela), reaproveitada em todo reenvio.
  const chave = useRef<string | null>(null);

  useEffect(() => {
    document.title = "Novo produto — Painel Dogmania";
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

  const gravar = useCallback(
    (corpo: ProdutoEntrada) => {
      chave.current ??= novaChaveIdempotencia();
      return cadastrarProduto(sessao.csrf_token, chave.current, corpo);
    },
    [sessao.csrf_token],
  );

  if (estado.tipo === "sucesso") {
    return (
      <FormularioProduto
        operacao="cadastro"
        categorias={estado.dados}
        inicial={valoresIniciais()}
        gravar={gravar}
      />
    );
  }
  return (
    <section className="produto-form">
      <TopoSemFormulario titulo="Novo produto" />
      <TelaComRecurso
        estado={estado}
        recarregar={recarregar}
        rotuloCarregando="Carregando categorias…"
        tituloVazio="Nenhuma categoria cadastrada."
        descricaoVazio="Todo produto precisa de uma categoria. Crie uma antes de cadastrar."
      >
        {() => null}
      </TelaComRecurso>
      {estado.tipo === "vazio" ? (
        <Link to={`${CAMINHO_PAINEL}/categorias`} className="botao">
          Gerenciar categorias
        </Link>
      ) : null}
    </section>
  );
}
