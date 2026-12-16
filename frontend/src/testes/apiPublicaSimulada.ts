/**
 * Respostas simuladas da API pública (Lote 1D) para testes de componente.
 * Os formatos seguem o contrato v0 (docs/api/openapi-v0.json), com `ligadas_ids` (ADR-005).
 */
import { vi } from "vitest";

export type Tratador = () => Response | Promise<Response>;

export function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const erro = (status: number) =>
  json(status, { codigo: status === 503 ? "servico_indisponivel" : "erro_interno", mensagem: "Falhou.", campos: [] });

/** Simula a API por "MÉTODO caminho"; cada rota pode ter uma fila (a última resposta se repete). */
export function simularApi(rotas: Record<string, Tratador | Tratador[]>) {
  const chamadas: string[] = [];
  const espiao = vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = new URL(String(entrada), "http://localhost");
    const chave = `${init?.method ?? "GET"} ${url.pathname}`;
    chamadas.push(`${chave}${url.search}`);
    const tratador = rotas[chave];
    if (!tratador) return erro(404);
    const proximo = Array.isArray(tratador) ? (tratador.length > 1 ? tratador.shift() : tratador[0]) : tratador;
    if (!proximo) throw new Error(`fila vazia: ${chave}`);
    return proximo();
  });
  const contar = (prefixo: string) => chamadas.filter((c) => c.startsWith(prefixo)).length;
  return { chamadas, espiao, contar };
}

export const CAES = "11111111-1111-4111-8111-111111111111";
export const GATOS = "22222222-2222-4222-8222-222222222222";
export const RACAO_CAES = "33333333-3333-4333-8333-333333333333";
export const COLEIRAS_CAES = "44444444-4444-4444-8444-444444444444";
export const AREIA_GATOS = "55555555-5555-4555-8555-555555555555";

export const CATEGORIAS = [
  {
    id: CAES,
    nome: "Cães",
    subcategorias: [
      { id: RACAO_CAES, nome: "Ração", ligadas_ids: [] },
      { id: COLEIRAS_CAES, nome: "Coleiras, Guias e Peitorais", ligadas_ids: [] },
    ],
  },
  {
    id: GATOS,
    nome: "Gatos",
    subcategorias: [{ id: AREIA_GATOS, nome: "Areias e Banheiros", ligadas_ids: [] }],
  },
];

export const LOJA = {
  nome: "Dogmania Pet Shop",
  endereco: "Av. Exemplo, 100",
  cidade: "Maringá",
  uf: "PR",
  cep: "87000-000",
  telefones: ["(44) 3000-0000"],
  whatsapp: "5544999990000",
  link_whatsapp: "https://wa.me/5544999990000",
  instagram: "@dogmania",
  link_instagram: "https://www.instagram.com/dogmania",
  horarios: [],
  observacao_horarios: null,
};

export function produto(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    nome: `Produto ${n}`,
    preco: `${n}9.90`,
    selo: null,
    imagem_url: `https://imagens.exemplo.com/p${n}.webp`,
    categoria: { id: CAES, nome: "Cães" },
    subcategoria: null,
    ...extra,
  };
}
