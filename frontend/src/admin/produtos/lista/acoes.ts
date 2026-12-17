/** Tradução dos erros das escritas da lista (F11, F12) para a tela, seguindo o F03 e o F17. */
import { ErroApi } from "../../../api/cliente";
import { ROTULO_DISPONIBILIDADE } from "./produtosAdminApi";
import type { Disponibilidade } from "./produtosAdminApi";

/** O verbo que aparece nas mensagens de falha. */
export type Verbo = "salvar" | "excluir";

export type Desfecho =
  /** 401: a sessão acabou; o painel volta ao login. */
  | { tipo: "sem_acesso" }
  /** O estado no servidor pode ter mudado: relê a lista e mostra a mensagem. */
  | { tipo: "recarregar"; mensagem: string }
  /** Nada mudou: só mostra a mensagem. */
  | { tipo: "mensagem"; mensagem: string };

export const MENSAGEM_NAO_EXISTE =
  "Este produto não existe mais (outra pessoa pode tê-lo excluído). A lista foi atualizada.";
export const MENSAGEM_INCERTO =
  "Não foi possível saber se a alteração foi salva. A lista foi atualizada: confira antes de repetir.";
export const MENSAGEM_CSRF =
  "Não foi possível confirmar a sua sessão. Recarregue a página e tente de novo.";

export function desfechoDoErro(erro: unknown, verbo: Verbo): Desfecho {
  if (!(erro instanceof ErroApi)) {
    return { tipo: "mensagem", mensagem: `Não foi possível ${verbo}. Tente novamente.` };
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
            tipo: "mensagem",
            mensagem: `Não foi possível ${verbo} agora. Nada foi alterado; tente de novo em instantes.`,
          };
    case "proibido":
      return { tipo: "mensagem", mensagem: MENSAGEM_CSRF };
    case "conflito":
    case "dados_invalidos":
      return { tipo: "mensagem", mensagem: erro.message };
    default:
      return { tipo: "mensagem", mensagem: `Não foi possível ${verbo}. Tente novamente.` };
  }
}

/** RN-19 e RN-20: a mensagem diz o efeito no site público. */
export function sucessoDisponibilidade(nome: string, disponibilidade: Disponibilidade): string {
  return disponibilidade === "sem_estoque"
    ? `${nome} agora está ${ROTULO_DISPONIBILIDADE.sem_estoque} e não aparece no site.`
    : `${nome} voltou a ficar ${ROTULO_DISPONIBILIDADE.a_venda} e aparece no site.`;
}
