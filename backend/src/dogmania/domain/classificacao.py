"""Classificação compartilhada da RN-12: contrato estável entre os Lotes 1B e 1C (ADR-005).

É o **ponto único de leitura das ligações**: o catálogo (1B) calcula aqui a lista de ids e a
passa para a consulta; ninguém mais lê ``Subcategoria.ligadas_ids`` diretamente. A forma de
guardar as ligações é do Lote 1C.
"""

from __future__ import annotations

from collections.abc import Iterable
from uuid import UUID

from dogmania.domain.categoria import Categoria, Subcategoria


def _ligadas(todas: list[Subcategoria], alvo: Subcategoria) -> set[UUID]:
    """Ligadas diretamente a ``alvo``, nos dois sentidos, mesmo que só uma ponta registre."""
    existentes = {s.id for s in todas}
    diretas = {i for i in alvo.ligadas_ids if i in existentes}
    reversas = {s.id for s in todas if alvo.id in s.ligadas_ids}
    return (diretas | reversas) - {alvo.id}


def subcategorias_equivalentes(categorias: Iterable[Categoria], subcategoria_id: UUID) -> set[UUID]:
    """A própria subcategoria mais as ligadas a ela, nos dois sentidos (RN-12).

    Um produto cadastrado em qualquer uma delas aparece ao filtrar por ``subcategoria_id``.
    A ligação é direta: não se propaga para ligações das ligadas. Id inexistente → vazio.
    """
    todas = [s for c in categorias for s in c.subcategorias]
    alvo = next((s for s in todas if s.id == subcategoria_id), None)
    if alvo is None:
        return set()
    return {subcategoria_id} | _ligadas(todas, alvo)


def subcategorias_ligadas_a_categoria(
    categorias: Iterable[Categoria], categoria_id: UUID
) -> set[UUID]:
    """Subcategorias de **outras** categorias ligadas a alguma subcategoria desta (RN-12).

    Ao filtrar o catálogo por ``categoria_id``, entram os produtos da própria categoria mais os
    cadastrados nestas subcategorias. Categoria inexistente → vazio.
    """
    lista = list(categorias)
    categoria = next((c for c in lista if c.id == categoria_id), None)
    if categoria is None:
        return set()
    todas = [s for c in lista for s in c.subcategorias]
    proprias = {s.id for s in categoria.subcategorias}
    ligadas: set[UUID] = set()
    for sub in categoria.subcategorias:
        ligadas |= _ligadas(todas, sub)
    return ligadas - proprias
