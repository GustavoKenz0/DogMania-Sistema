/** Leituras públicas usadas pelo cabeçalho e pela home (contrato v0). */
import { pedir } from "../../api/cliente";
import type { components } from "../../api/esquema";
import type { CategoriaMenu } from "./tipos";

export type DadosLoja = components["schemas"]["DadosLoja"];

export function listarCategorias(sinal: AbortSignal): Promise<CategoriaMenu[]> {
  return pedir<CategoriaMenu[]>("/api/categorias", { sinal });
}

export function obterLoja(sinal: AbortSignal): Promise<DadosLoja> {
  return pedir<DadosLoja>("/api/loja", { sinal });
}
