/** Tradução dos erros de gravação do produto e do envio de imagem para a tela (F09, F10, F13, F17). */
import { ErroApi } from "../../../api/cliente";
import { CAMPOS_PRODUTO } from "./estadoFormulario";
import type { CampoProduto, ErrosCampos } from "./estadoFormulario";
import { ERRO_TAMANHO } from "./imagem";
import { CODIGO_TEMPO_ESGOTADO } from "./produtosApi";

export type Operacao = "cadastro" | "edicao";

export type DesfechoGravacao =
  | { tipo: "sem_acesso" }
  | { tipo: "nao_existe" }
  | { tipo: "formulario"; mensagem?: string; campos: ErrosCampos };

const MENSAGEM_INCERTO: Record<Operacao, string> = {
  cadastro:
    "Não foi possível confirmar se o produto foi cadastrado. Clique de novo em “Cadastrar produto”: o reenvio é reconhecido pela loja e não cria produto repetido.",
  edicao:
    "Não foi possível confirmar se as alterações foram salvas. Você pode salvar de novo: a gravação substitui os dados, sem duplicar nada.",
};
const MENSAGEM_FORA = "Não foi possível salvar agora. Nada foi gravado; tente de novo em instantes.";
const MENSAGEM_CSRF = "Não foi possível confirmar a sua sessão. Recarregue a página e tente de novo.";
const MENSAGEM_PADRAO = "Não foi possível salvar. Tente novamente.";
export const MENSAGEM_NAO_EXISTE = "Este produto não existe mais (outra pessoa pode tê-lo excluído).";

function campoConhecido(nome: string): nome is CampoProduto {
  return (CAMPOS_PRODUTO as readonly string[]).includes(nome);
}

export function desfechoDaGravacao(erro: unknown, operacao: Operacao): DesfechoGravacao {
  if (!(erro instanceof ErroApi)) return { tipo: "formulario", mensagem: MENSAGEM_PADRAO, campos: {} };
  switch (erro.tipo) {
    case "nao_autenticado":
      return { tipo: "sem_acesso" };
    case "nao_encontrado":
      return operacao === "edicao"
        ? { tipo: "nao_existe" }
        : { tipo: "formulario", mensagem: erro.message, campos: {} };
    case "indisponivel":
      return {
        tipo: "formulario",
        mensagem: erro.incerto ? MENSAGEM_INCERTO[operacao] : MENSAGEM_FORA,
        campos: {},
      };
    case "dados_invalidos": {
      const campos: ErrosCampos = {};
      let desconhecido = erro.campos.length === 0;
      for (const c of erro.campos) {
        const trecho = c.campo.split(".")[0] ?? c.campo;
        // As fotos são um campo só na tela (ADR-013).
        const nome = trecho === "imagens_extras" ? "imagem" : trecho;
        if (campoConhecido(nome)) campos[nome] ??= c.mensagem;
        else desconhecido = true;
      }
      return { tipo: "formulario", mensagem: desconhecido ? erro.message : undefined, campos };
    }
    case "conflito":
      return { tipo: "formulario", mensagem: erro.message, campos: {} };
    case "proibido":
      return { tipo: "formulario", mensagem: MENSAGEM_CSRF, campos: {} };
    default:
      return {
        tipo: "formulario",
        mensagem: erro.incerto ? MENSAGEM_INCERTO[operacao] : MENSAGEM_PADRAO,
        campos: {},
      };
  }
}

export type DesfechoEnvioImagem = { tipo: "sem_acesso" } | { tipo: "erro"; mensagem: string };

const MENSAGEM_SEM_ARMAZENAMENTO =
  "O envio de imagens não está disponível agora. Use um endereço HTTPS.";

/** RF-ADM-10: falha no envio informa o problema e permite usar um endereço HTTPS. */
export function desfechoDoEnvio(erro: unknown): DesfechoEnvioImagem {
  if (!(erro instanceof ErroApi)) {
    return { tipo: "erro", mensagem: "Não foi possível enviar a imagem. Tente novamente." };
  }
  if (erro.tipo === "nao_autenticado") return { tipo: "sem_acesso" };
  if (erro.codigo === CODIGO_TEMPO_ESGOTADO) return { tipo: "erro", mensagem: erro.message };
  if (erro.status === 413) return { tipo: "erro", mensagem: ERRO_TAMANHO };
  if (erro.tipo === "dados_invalidos") {
    return { tipo: "erro", mensagem: erro.campos[0]?.mensagem ?? erro.message };
  }
  if (erro.tipo === "proibido") return { tipo: "erro", mensagem: MENSAGEM_CSRF };
  // RNF-14: o limite de envios é temporário, e a mensagem do servidor diz para aguardar.
  if (erro.tipo === "muitas_tentativas") return { tipo: "erro", mensagem: erro.message };
  if (erro.tipo === "indisponivel" || erro.status === 501) {
    return { tipo: "erro", mensagem: MENSAGEM_SEM_ARMAZENAMENTO };
  }
  return { tipo: "erro", mensagem: "Não foi possível enviar a imagem. Tente novamente." };
}
