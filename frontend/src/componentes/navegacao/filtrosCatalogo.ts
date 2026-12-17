/**
 * Filtros do catálogo no endereço (F02, F17, RN-26, RF-NAV-01). Os nomes dos parâmetros são os
 * mesmos de GET /api/produtos no contrato v0: `busca`, `categoria` e `subcategoria` (UUID),
 * mais `promocao` (ADR-007), que no endereço vale "1" e na API vale `true`.
 * Também serve à página do catálogo (Lote 1B) para ler um link direto ou uma recarga.
 */
import type { CategoriaMenu } from "./tipos";

export const CAMINHO_CATALOGO = "/catalogo";
/** Limite do contrato (ADR-002, seção 2.5). */
export const LIMITE_BUSCA = 100;

export interface FiltrosCatalogo {
  busca?: string;
  categoria?: string;
  subcategoria?: string;
  /** Só produtos com selo de promoção (RN-13a). */
  promocao?: true;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizarBusca(valor: string | null | undefined): string | undefined {
  const texto = (valor ?? "").trim().slice(0, LIMITE_BUSCA).trim();
  return texto || undefined;
}

function normalizarId(valor: string | null | undefined): string | undefined {
  return valor && UUID.test(valor) ? valor.toLowerCase() : undefined;
}

function semVazios(filtros: FiltrosCatalogo): FiltrosCatalogo {
  const saida: FiltrosCatalogo = {};
  if (filtros.busca) saida.busca = filtros.busca;
  if (filtros.categoria) saida.categoria = filtros.categoria;
  if (filtros.subcategoria) saida.subcategoria = filtros.subcategoria;
  if (filtros.promocao) saida.promocao = true;
  return saida;
}

/** Leitura sintática: descarta o que não tem o formato do contrato, sem erro para o visitante. */
export function lerFiltros(parametros: URLSearchParams): FiltrosCatalogo {
  return semVazios({
    busca: normalizarBusca(parametros.get("busca")),
    categoria: normalizarId(parametros.get("categoria")),
    subcategoria: normalizarId(parametros.get("subcategoria")),
    promocao: parametros.get("promocao") === "1" ? true : undefined,
  });
}

/** Leitura semântica: categoria excluída cai com a subcategoria; subcategoria tem de ser da categoria. */
export function validarFiltros(filtros: FiltrosCatalogo, categorias: readonly CategoriaMenu[]): FiltrosCatalogo {
  const { busca, categoria, subcategoria, promocao } = filtros;
  if (categoria) {
    const encontrada = categorias.find((c) => c.id === categoria);
    if (!encontrada) return semVazios({ busca, promocao });
    const subValida = subcategoria && encontrada.subcategorias.some((s) => s.id === subcategoria);
    return semVazios({ busca, categoria, subcategoria: subValida ? subcategoria : undefined, promocao });
  }
  const subExiste = subcategoria && categorias.some((c) => c.subcategorias.some((s) => s.id === subcategoria));
  return semVazios({ busca, subcategoria: subExiste ? subcategoria : undefined, promocao });
}

/** Endereço do catálogo com os filtros, na ordem busca → categoria → subcategoria. */
export function urlCatalogo(filtros: FiltrosCatalogo): string {
  const parametros = new URLSearchParams();
  const busca = normalizarBusca(filtros.busca);
  if (busca) parametros.set("busca", busca);
  if (filtros.categoria) parametros.set("categoria", filtros.categoria);
  if (filtros.subcategoria) parametros.set("subcategoria", filtros.subcategoria);
  if (filtros.promocao) parametros.set("promocao", "1");
  const texto = parametros.toString();
  return texto ? `${CAMINHO_CATALOGO}?${texto}` : CAMINHO_CATALOGO;
}
