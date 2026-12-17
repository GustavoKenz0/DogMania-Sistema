/**
 * Página e endereço do catálogo (RN-48, RF-NAV-01). Os filtros usam a mesma leitura do
 * cabeçalho (componentes/navegacao/filtrosCatalogo, Lote 1D); aqui só entra a página.
 */
import { urlCatalogo } from "../componentes/navegacao/filtrosCatalogo";
import type { FiltrosCatalogo } from "../componentes/navegacao/filtrosCatalogo";

/**
 * RF-COM-04 (3º critério): de quanto em quanto tempo o catálogo aberto relê os produtos.
 * Os requisitos não fixam o intervalo; 60 s é a escolha do projeto (ADR-006 §2.6).
 */
export const INTERVALO_ATUALIZACAO_CATALOGO_MS = 60_000;

/** Limite de sanidade: acima disso o número não é uma página real e volta ao padrão. */
const PAGINA_MAXIMA = 10_000;

/** RN-48: ordens oferecidas ao visitante, com o nome de cada uma. A primeira é a padrão. */
export const ORDENS = [
  { valor: "recentes", rotulo: "Mais recentes" },
  { valor: "menor_preco", rotulo: "Menor preço" },
  { valor: "maior_preco", rotulo: "Maior preço" },
  { valor: "nome", rotulo: "Nome (A–Z)" },
] as const;

export type OrdemCatalogo = (typeof ORDENS)[number]["valor"];
export const ORDEM_PADRAO: OrdemCatalogo = "recentes";

/** Ordem desconhecida no endereço volta à padrão, sem erro (RN-48). */
export function lerOrdem(parametros: URLSearchParams): OrdemCatalogo {
  const valor = parametros.get("ordem");
  return ORDENS.find((o) => o.valor === valor)?.valor ?? ORDEM_PADRAO;
}

/** Página inválida (texto, zero, negativa, fração, enorme) volta para 1, sem erro (RN-48). */
export function lerPagina(parametros: URLSearchParams): number {
  const texto = parametros.get("pagina") ?? "";
  if (!/^\d{1,5}$/.test(texto)) return 1;
  const numero = Number(texto);
  return numero >= 1 && numero <= PAGINA_MAXIMA ? numero : 1;
}

/**
 * Endereço canônico: filtros na ordem do cabeçalho, depois `ordem` (omitida quando é a padrão)
 * e `pagina` (só a partir da segunda).
 */
export function enderecoCatalogo(
  filtros: FiltrosCatalogo,
  pagina: number,
  ordem: OrdemCatalogo = ORDEM_PADRAO,
): string {
  const extras = new URLSearchParams();
  if (ordem !== ORDEM_PADRAO) extras.set("ordem", ordem);
  if (pagina > 1) extras.set("pagina", String(pagina));
  const base = urlCatalogo(filtros);
  const texto = extras.toString();
  if (!texto) return base;
  return `${base}${base.includes("?") ? "&" : "?"}${texto}`;
}
