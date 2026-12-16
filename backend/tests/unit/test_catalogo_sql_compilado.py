"""Caixa branca do ``CatalogoPublicoSql`` sem banco: o SQL gerado no dialeto PostgreSQL.

A execução real está em ``tests/integration/test_catalogo_sql.py`` (CI com Postgres).
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any, cast
from uuid import uuid4

import pytest
from sqlalchemy import Engine, and_, select
from sqlalchemy.dialects import postgresql

from dogmania.adapters.outbound.sqlalchemy.catalogo import (
    CatalogoPublicoSql,
    _condicoes,
    _consulta_da_pagina,
    _ordenacao,
)
from dogmania.adapters.outbound.sqlalchemy.tabelas import produtos
from dogmania.application.catalogo_tipos import OrdemCatalogo
from dogmania.application.ports.outbound.consultas import FiltroCatalogo
from dogmania.application.ports.outbound.paginacao import PedidoPagina


def _sql(filtro: FiltroCatalogo) -> str:
    consulta = (
        select(produtos.c.id).where(and_(*_condicoes(filtro))).order_by(*_ordenacao(filtro.ordem))
    )
    return str(consulta.compile(dialect=postgresql.dialect()))


def test_sempre_filtra_a_venda_com_parametro() -> None:
    sql = _sql(FiltroCatalogo())
    assert "produtos.disponibilidade = %(disponibilidade_1)s::VARCHAR" in sql
    assert "ORDER BY produtos.criado_em DESC, produtos.id ASC" in sql


def test_busca_usa_a_expressao_do_indice_trigram_e_escape() -> None:
    sql = _sql(FiltroCatalogo(termo=" ração "))
    # Mesma árvore do índice (|| associa à esquerda): (nome || ' ') || descricao.
    assert "dogmania_normalizar((produtos.nome || ' ') || produtos.descricao)" in sql


def test_termo_vazio_nao_gera_like() -> None:
    assert "LIKE" not in _sql(FiltroCatalogo(termo="   "))


def test_categoria_com_e_sem_ligacoes() -> None:
    sozinha = _sql(FiltroCatalogo(categoria_id=uuid4()))
    assert "produtos.categoria_id = " in sozinha and " OR " not in sozinha
    ligada = _sql(
        FiltroCatalogo(categoria_id=uuid4(), subcategorias_da_categoria=frozenset({uuid4()}))
    )
    assert "produtos.categoria_id = " in ligada and "OR produtos.subcategoria_id IN" in ligada


def test_subcategorias_vazias_nao_devolvem_nada() -> None:
    assert "false" in _sql(FiltroCatalogo(subcategorias=frozenset()))
    assert "produtos.subcategoria_id IN" in _sql(FiltroCatalogo(subcategorias=frozenset({uuid4()})))


@pytest.mark.parametrize(
    ("ordem", "trecho"),
    [
        (OrdemCatalogo.MENOR_PRECO, "ORDER BY produtos.preco ASC, produtos.criado_em DESC"),
        (OrdemCatalogo.MAIOR_PRECO, "ORDER BY produtos.preco DESC, produtos.criado_em DESC"),
        (OrdemCatalogo.NOME, 'ORDER BY dogmania_normalizar(produtos.nome) COLLATE "C" ASC'),
    ],
)
def test_ordenacoes(ordem: OrdemCatalogo, trecho: str) -> None:
    assert trecho in _sql(FiltroCatalogo(ordem=ordem))


# ---------- revisão independente (15/12/2026): página enorme, snapshot e escape ----------


class _Resultado:
    def __init__(self, linhas: list[Any], total: int) -> None:
        self._linhas = linhas
        self._total = total

    def all(self) -> list[Any]:
        return self._linhas

    def scalar_one(self) -> int:
        return self._total


class _MotorFalso:
    """Registra o SQL executado; a consulta paginada devolve ``linhas``, a contagem ``total``."""

    def __init__(self, linhas: list[Any] | None = None, total: int = 0) -> None:
        self.sqls: list[str] = []
        self._linhas = linhas or []
        self._total = total

    @contextmanager
    def connect(self) -> Iterator[_MotorFalso]:
        yield self

    def execute(self, consulta: Any) -> _Resultado:
        self.sqls.append(str(consulta.compile(dialect=postgresql.dialect())))
        return _Resultado(self._linhas, self._total)


def _catalogo(motor: _MotorFalso) -> CatalogoPublicoSql:
    return CatalogoPublicoSql(cast(Engine, motor))


@pytest.mark.parametrize("pagina", [200_000_000, 10**30])
def test_pagina_enorme_nao_chega_ao_offset(pagina: int) -> None:
    motor = _MotorFalso(total=7)
    resultado = _catalogo(motor).buscar(
        FiltroCatalogo(pagina=PedidoPagina(pagina=pagina, tamanho=12))
    )
    assert resultado.itens == [] and resultado.total == 7
    assert len(motor.sqls) == 1
    assert "OFFSET" not in motor.sqls[0] and "count(*)" in motor.sqls[0]


def test_contagem_vem_na_mesma_consulta_da_pagina() -> None:
    sql = str(_consulta_da_pagina(FiltroCatalogo()).compile(dialect=postgresql.dialect()))
    assert "count(*) OVER ()" in sql and "LIMIT" in sql and "OFFSET" in sql


def test_pagina_vazia_faz_a_contagem_separada() -> None:
    motor = _MotorFalso(linhas=[], total=3)
    resultado = _catalogo(motor).buscar(FiltroCatalogo(pagina=PedidoPagina(pagina=9, tamanho=12)))
    assert resultado.total == 3 and resultado.itens == []
    assert len(motor.sqls) == 2 and "OVER" in motor.sqls[0] and "OVER" not in motor.sqls[1]


def test_escape_do_like_depois_de_normalizar() -> None:
    """O padrão é normalizado e só depois escapado, no próprio SQL (ADR-004, 2.3)."""
    sql = _sql(FiltroCatalogo(termo="100%"))
    assert "replace(replace(replace(dogmania_normalizar(" in sql
    assert "ESCAPE '\\'" in sql
