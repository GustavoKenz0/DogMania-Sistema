"""Classificação compartilhada da RN-12: contrato estável entre os Lotes 1B e 1C.

O catálogo (1B) só usa ``subcategorias_equivalentes``; a forma de guardar as ligações é do
Lote 1C, que pode trocar o modelo desde que esta função continue com o mesmo resultado.
"""

from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from dogmania.domain.categoria import Categoria


def subcategorias_equivalentes(categorias: Iterable[Categoria], subcategoria_id: UUID) -> set[UUID]:
    """A própria subcategoria mais as ligadas a ela, nos dois sentidos (RN-12).

    Um produto cadastrado em qualquer uma delas aparece ao filtrar por ``subcategoria_id``.
    A ligação é direta: não se propaga para ligações das ligadas. Id inexistente → vazio.
    """
    todas = [s for c in categorias for s in c.subcategorias]
    if not any(s.id == subcategoria_id for s in todas):
        return set()
    equivalentes = {subcategoria_id}
    for sub in todas:
        if sub.associada_a_id == subcategoria_id:
            equivalentes.add(sub.id)
        if sub.id == subcategoria_id and sub.associada_a_id is not None:
            equivalentes.add(sub.associada_a_id)
    return equivalentes
