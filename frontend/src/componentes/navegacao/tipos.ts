/**
 * Só o que o menu usa de `CategoriaPublica` (GET /api/categorias). Tipo local de propósito:
 * campos que o menu não lê (ex.: `ligadas_ids`, ADR-005) podem mudar sem afetar a navegação.
 */
export interface OpcaoMenu {
  id: string;
  nome: string;
}

export interface CategoriaMenu extends OpcaoMenu {
  subcategorias: OpcaoMenu[];
}
