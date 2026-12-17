/** Chamadas da lista administrativa de produtos (F08, F11, F12 · Lote 2A), no formato do contrato v0. */
import { pedir } from "../../../api/cliente";
import type { components } from "../../../api/esquema";

export type ProdutoAdmin = components["schemas"]["ProdutoAdmin"];
export type PaginaProdutosAdmin = components["schemas"]["PaginaProdutosAdmin"];
export type Disponibilidade = components["schemas"]["Disponibilidade"];
export type FiltroDisponibilidade = components["schemas"]["FiltroDisponibilidade"];

/** maxLength de `busca` no contrato. */
export const BUSCA_MAX = 100;

export const ROTULO_DISPONIBILIDADE: Record<Disponibilidade, string> = {
  a_venda: "À venda",
  sem_estoque: "Sem estoque",
};

const FILTROS: readonly FiltroDisponibilidade[] = ["todos", "a_venda", "sem_estoque"];

export interface FiltrosLista {
  busca: string;
  disponibilidade: FiltroDisponibilidade;
  pagina: number;
  /** Aba "Em promoção" (RN-13a, ADR-007). */
  promocao?: boolean;
}

const BASE = "/api/admin/produtos";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O id vai no caminho: só aceita UUID, para nunca montar outra rota (ex.: "../sessao"). */
function caminhoDoProduto(id: string): string {
  if (!UUID.test(id)) throw new Error("Identificador de produto inválido.");
  return `${BASE}/${id}`;
}

/** Endereço da tela de edição (Lote 2B); null quando o id não é UUID (o link não é mostrado). */
export function enderecoEdicao(id: string): string | null {
  return UUID.test(id) ? `/dogmania-painel/produtos/${encodeURIComponent(id)}/editar` : null;
}

/** Filtros guardados no endereço; valor inválido volta ao padrão, sem erro (como a RN-48 no público). */
export function lerFiltros(parametros: URLSearchParams): FiltrosLista {
  const busca = (parametros.get("busca") ?? "").trim().slice(0, BUSCA_MAX);
  const filtro = parametros.get("disponibilidade") ?? "";
  const disponibilidade = (FILTROS as readonly string[]).includes(filtro)
    ? (filtro as FiltroDisponibilidade)
    : "todos";
  const textoPagina = parametros.get("pagina") ?? "";
  const pagina = /^[1-9]\d{0,5}$/.test(textoPagina) ? Number(textoPagina) : 1;
  // Aba "Em promoção" (RN-13a, ADR-007): só junto de "todos", para as abas não se misturarem.
  const promocao = parametros.get("promocao") === "1" && disponibilidade === "todos";
  return promocao ? { busca, disponibilidade, pagina, promocao } : { busca, disponibilidade, pagina };
}

/** O inverso de `lerFiltros`, sem os valores padrão (endereço curto). */
export function enderecoDosFiltros(filtros: FiltrosLista): URLSearchParams {
  const parametros = new URLSearchParams();
  if (filtros.busca) parametros.set("busca", filtros.busca);
  if (filtros.disponibilidade !== "todos") parametros.set("disponibilidade", filtros.disponibilidade);
  if (filtros.promocao) parametros.set("promocao", "1");
  if (filtros.pagina > 1) parametros.set("pagina", String(filtros.pagina));
  return parametros;
}

export function listarProdutosAdmin(
  filtros: FiltrosLista,
  sinal?: AbortSignal,
): Promise<PaginaProdutosAdmin> {
  return pedir<PaginaProdutosAdmin>(BASE, {
    sinal,
    query: {
      busca: filtros.busca,
      disponibilidade: filtros.disponibilidade,
      promocao: filtros.promocao ? true : undefined,
      pagina: filtros.pagina,
    },
  });
}

export async function alterarDisponibilidade(
  csrf: string,
  id: string,
  disponibilidade: Disponibilidade,
): Promise<ProdutoAdmin> {
  return pedir<ProdutoAdmin>(`${caminhoDoProduto(id)}/disponibilidade`, {
    metodo: "PUT",
    csrf,
    corpo: { disponibilidade },
  });
}

export async function excluirProduto(csrf: string, id: string): Promise<undefined> {
  return pedir<undefined>(caminhoDoProduto(id), { metodo: "DELETE", csrf });
}

/** "Cães › Ração"; sem subcategoria atual, mostra a legada (RN-11); sem nenhuma, só a categoria. */
export function classificacaoDoProduto(produto: ProdutoAdmin): string {
  const sub = produto.subcategoria?.nome ?? produto.subcategoria_legada;
  return sub ? `${produto.categoria.nome} › ${sub}` : produto.categoria.nome;
}
