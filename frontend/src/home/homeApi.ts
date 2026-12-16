import { pedir } from "../api/cliente";
import type { components } from "../api/esquema";
import { escolherDestaques } from "./destaques";

export type ProdutoDestaque = components["schemas"]["ProdutoResumo"];

/** GET /api/destaques (RN-30, implementado pelo Lote 1B), já limitado a 4 itens sem repetição. */
export async function listarDestaques(sinal: AbortSignal): Promise<ProdutoDestaque[]> {
  return escolherDestaques(await pedir<ProdutoDestaque[]>("/api/destaques", { sinal }));
}
