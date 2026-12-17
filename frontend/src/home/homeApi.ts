import { pedir } from "../api/cliente";
import type { components } from "../api/esquema";
import { escolherDestaques } from "./destaques";

export type ProdutoDestaque = components["schemas"]["ProdutoResumo"];

/** GET /api/destaques (RN-30, implementado pelo Lote 1B), já limitado a 4 itens sem repetição. */
export async function listarDestaques(sinal: AbortSignal): Promise<ProdutoDestaque[]> {
  return escolherDestaques(await pedir<ProdutoDestaque[]>("/api/destaques", { sinal }));
}

type PaginaProdutosPublicos = components["schemas"]["PaginaProdutosPublicos"];

/** Até 4 produtos À venda com selo de promoção (RN-13a, ADR-007): GET /api/produtos?promocao=true. */
export async function listarPromocoes(sinal: AbortSignal): Promise<ProdutoDestaque[]> {
  const pagina = await pedir<PaginaProdutosPublicos>("/api/produtos", {
    query: { promocao: true, tamanho: 4 },
    sinal,
  });
  return pagina.itens.slice(0, 4);
}
