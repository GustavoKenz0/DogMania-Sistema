/** Leituras do catálogo público (contrato v0: GET /api/produtos, /produtos/{id}, /relacionados). */
import { ErroApi, pedir } from "../api/cliente";
import type { components } from "../api/esquema";
import type { FiltrosCatalogo } from "../componentes/navegacao/filtrosCatalogo";
import { ORDEM_PADRAO } from "./parametros";
import type { OrdemCatalogo } from "./parametros";

export type ProdutoResumo = components["schemas"]["ProdutoResumo"];
export type ProdutoDetalhe = components["schemas"]["ProdutoDetalhe"];
export type PaginaProdutos = components["schemas"]["PaginaProdutosPublicos"];

export function buscarProdutos(
  filtros: FiltrosCatalogo,
  pagina: number,
  ordem: OrdemCatalogo,
  sinal: AbortSignal,
): Promise<PaginaProdutos> {
  return pedir<PaginaProdutos>("/api/produtos", {
    // A ordem padrão não vai na consulta: a API já a aplica (ADR-004).
    query: { ...filtros, ordem: ordem === ORDEM_PADRAO ? undefined : ordem, pagina },
    sinal,
  });
}

/** `null` quando o produto não está no catálogo (inexistente, excluído ou Sem estoque, RN-28). */
export async function obterProduto(id: string, sinal: AbortSignal): Promise<ProdutoDetalhe | null> {
  try {
    return await pedir<ProdutoDetalhe>(`/api/produtos/${encodeURIComponent(id)}`, { sinal });
  } catch (erro) {
    if (erro instanceof ErroApi && erro.tipo === "nao_encontrado") return null;
    throw erro;
  }
}

export function listarRelacionados(id: string, sinal: AbortSignal): Promise<ProdutoResumo[]> {
  return pedir<ProdutoResumo[]>(`/api/produtos/${encodeURIComponent(id)}/relacionados`, { sinal });
}
