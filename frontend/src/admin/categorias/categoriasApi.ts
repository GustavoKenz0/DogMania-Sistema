/** Chamadas da gestão de categorias (F03 · Lote 1C), no formato do contrato (ADR-005). */
import { pedir } from "../../api/cliente";
import type { components } from "../../api/esquema";

export type CategoriaAdmin = components["schemas"]["CategoriaAdmin"];
export type SubcategoriaAdmin = components["schemas"]["SubcategoriaAdmin"];

/** Os mesmos limites do servidor (ADR-002 2.5, ADR-005). */
export const NOME_MIN = 2;
export const NOME_MAX = 80;
export const LIGACOES_MAX = 50;

const BASE = "/api/admin/categorias";

export function listarCategoriasAdmin(sinal?: AbortSignal): Promise<CategoriaAdmin[]> {
  return pedir<CategoriaAdmin[]>(BASE, { sinal });
}

export function criarCategoria(csrf: string, nome: string): Promise<CategoriaAdmin> {
  return pedir<CategoriaAdmin>(BASE, {
    metodo: "POST",
    csrf,
    corpo: { nome: nome.trim() },
  });
}

export function renomearCategoria(csrf: string, id: string, nome: string): Promise<CategoriaAdmin> {
  return pedir<CategoriaAdmin>(`${BASE}/${id}`, {
    metodo: "PUT",
    csrf,
    corpo: { nome: nome.trim() },
  });
}

export function excluirCategoria(csrf: string, id: string): Promise<undefined> {
  return pedir<undefined>(`${BASE}/${id}`, { metodo: "DELETE", csrf });
}

export function criarSubcategoria(
  csrf: string,
  categoriaId: string,
  nome: string,
  ligadasIds: string[],
): Promise<SubcategoriaAdmin> {
  return pedir<SubcategoriaAdmin>(`${BASE}/${categoriaId}/subcategorias`, {
    metodo: "POST",
    csrf,
    corpo: { nome: nome.trim(), ligadas_ids: ligadasIds },
  });
}

export function editarSubcategoria(
  csrf: string,
  categoriaId: string,
  subcategoriaId: string,
  nome: string,
  ligadasIds: string[],
): Promise<SubcategoriaAdmin> {
  return pedir<SubcategoriaAdmin>(`${BASE}/${categoriaId}/subcategorias/${subcategoriaId}`, {
    metodo: "PUT",
    csrf,
    corpo: { nome: nome.trim(), ligadas_ids: ligadasIds },
  });
}

export function excluirSubcategoria(
  csrf: string,
  categoriaId: string,
  subcategoriaId: string,
): Promise<undefined> {
  return pedir<undefined>(`${BASE}/${categoriaId}/subcategorias/${subcategoriaId}`, {
    metodo: "DELETE",
    csrf,
  });
}

export function textoQuantidade(n: number): string {
  return n === 1 ? "1 produto vinculado" : `${n} produtos vinculados`;
}

/** Validação na tela igual à do servidor (RN-10); o servidor continua decidindo. */
export function validarNome(nome: string, categoria: boolean): string | undefined {
  const aparado = nome.trim();
  if (!aparado) return "Informe o nome.";
  if (aparado.length < NOME_MIN) return `O nome precisa ter pelo menos ${NOME_MIN} caracteres.`;
  if (aparado.length > NOME_MAX) return `O nome pode ter no máximo ${NOME_MAX} caracteres.`;
  if (categoria && aparado.toLocaleLowerCase("pt-BR") === "todos") {
    return '"Todos" é reservado para o filtro do catálogo.';
  }
  return undefined;
}

/** Nome "Categoria › Subcategoria" de cada subcategoria, para mostrar as ligações. */
export function rotulosSubcategorias(categorias: CategoriaAdmin[]): Map<string, string> {
  const rotulos = new Map<string, string>();
  for (const categoria of categorias) {
    for (const sub of categoria.subcategorias) {
      rotulos.set(sub.id, `${categoria.nome} › ${sub.nome}`);
    }
  }
  return rotulos;
}

/** Ligações (pares, sem repetir) que somem ao excluir a categoria com as subcategorias dela. */
export function ligacoesDaCategoria(categoria: CategoriaAdmin): number {
  const pares = new Set<string>();
  for (const sub of categoria.subcategorias) {
    for (const outra of sub.ligadas_ids) {
      pares.add([sub.id, outra].sort().join("|"));
    }
  }
  return pares.size;
}
