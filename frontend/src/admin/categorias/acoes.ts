/** Tradução dos erros das escritas de categoria para a tela (F03 + F17). */
import { ErroApi } from "../../api/cliente";

/** O que o formulário mostra quando a gravação não foi confirmada. */
export interface FalhaAcao {
  mensagem?: string;
  campos: Record<string, string>;
}

/** O que a tela inteira faz com o erro, além (ou no lugar) do formulário. */
export type Desfecho =
  | { tipo: "formulario"; falha: FalhaAcao }
  | { tipo: "sem_acesso" }
  | { tipo: "recarregar"; mensagem: string };

export const MENSAGEM_NAO_EXISTE =
  "Este item não existe mais (outra pessoa pode tê-lo excluído). A lista foi atualizada.";
export const MENSAGEM_INCERTO =
  "Não foi possível saber se a alteração foi salva. A lista foi atualizada: confira antes de repetir.";
export const MENSAGEM_FORA =
  "Não foi possível salvar agora. Nada foi alterado; tente de novo em instantes.";
const MENSAGEM_CSRF =
  "Não foi possível confirmar a sua sessão. Recarregue a página e tente de novo.";
const MENSAGEM_PADRAO = "Não foi possível salvar. Tente novamente.";

export function desfechoDoErro(erro: unknown): Desfecho {
  if (!(erro instanceof ErroApi)) {
    return {
      tipo: "formulario",
      falha: { mensagem: MENSAGEM_PADRAO, campos: {} },
    };
  }
  switch (erro.tipo) {
    case "nao_autenticado":
      return { tipo: "sem_acesso" };
    case "nao_encontrado":
      return { tipo: "recarregar", mensagem: MENSAGEM_NAO_EXISTE };
    case "indisponivel":
      return erro.incerto
        ? { tipo: "recarregar", mensagem: MENSAGEM_INCERTO }
        : {
            tipo: "formulario",
            falha: { mensagem: MENSAGEM_FORA, campos: {} },
          };
    case "dados_invalidos": {
      const campos: Record<string, string> = {};
      for (const c of erro.campos) {
        const nome = c.campo.split(".")[0] ?? c.campo;
        campos[nome] ??= c.mensagem;
      }
      const chaves = Object.keys(campos);
      const conhecidos =
        chaves.length > 0 && chaves.every((c) => c === "nome" || c === "ligadas_ids");
      return {
        tipo: "formulario",
        falha: { mensagem: conhecidos ? undefined : erro.message, campos },
      };
    }
    case "conflito":
      return {
        tipo: "formulario",
        falha: { mensagem: erro.message, campos: {} },
      };
    case "proibido":
      return {
        tipo: "formulario",
        falha: { mensagem: MENSAGEM_CSRF, campos: {} },
      };
    default:
      return {
        tipo: "formulario",
        falha: { mensagem: MENSAGEM_PADRAO, campos: {} },
      };
  }
}
