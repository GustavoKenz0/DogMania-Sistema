"""Catálogo público no PostgreSQL (Lote 1B, ADR-004). Só leitura, só consultas parametrizadas.

Toda consulta parte de ``disponibilidade = 'a_venda'`` (RN-19, RN-22). As ligações da RN-12
chegam resolvidas em ``FiltroCatalogo`` (conjuntos de ids): este módulo não conhece o modelo das
ligações. A busca usa a mesma expressão do índice ``ix_produtos_busca_trgm`` (migração 0001).
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    Engine,
    Select,
    and_,
    false,
    func,
    literal_column,
    or_,
    select,
)

from dogmania.adapters.outbound.sqlalchemy import mapeamento as m
from dogmania.adapters.outbound.sqlalchemy.tabelas import produtos
from dogmania.application.catalogo_tipos import OrdemCatalogo
from dogmania.application.ports.outbound.consultas import (
    CatalogoPublicoPort,
    FiltroCatalogo,
)
from dogmania.application.ports.outbound.paginacao import Pagina
from dogmania.domain.produto import Produto
from dogmania.domain.valores import TRECHO_PROMOCAO, Disponibilidade

_A_VENDA = produtos.c.disponibilidade == Disponibilidade.A_VENDA.value
# Igual à expressão do índice trigram: nome || ' ' || descricao (literal, não parâmetro).
_TEXTO_BUSCAVEL = func.dogmania_normalizar(
    produtos.c.nome.op("||")(literal_column("' '")).op("||")(produtos.c.descricao)
)
_MAIS_RECENTES = (produtos.c.criado_em.desc(), produtos.c.id.desc())


# OFFSET do PostgreSQL: acima disso a página não existe e não vale a consulta (revisão 15/12).
DESLOCAMENTO_MAXIMO = 2**31 - 1


def _escapar_no_banco(expressao: ColumnElement[str]) -> ColumnElement[str]:
    """``\\``, ``%`` e ``_`` viram texto. Feito no SQL, **depois** de normalizar, para que
    nada que o ``unaccent`` produza vire curinga (ADR-004, 2.3)."""
    for caractere in ("\\", "%", "_"):
        expressao = func.replace(expressao, caractere, "\\" + caractere)
    return expressao


def contem_termo(alvo_normalizado: ColumnElement[str], termo: str) -> ColumnElement[bool]:
    """``alvo`` LIKE ``%`` + termo normalizado e escapado + ``%``. O alvo já vem normalizado."""
    termo_normalizado = _escapar_no_banco(func.dogmania_normalizar(termo))
    padrao = literal_column("'%'").op("||")(termo_normalizado).op("||")(literal_column("'%'"))
    return alvo_normalizado.like(padrao, escape="\\")


def condicao_de_busca(termo: str) -> ColumnElement[bool]:
    """Expressão do índice trigram (nome e descrição) contendo o termo."""
    return contem_termo(_TEXTO_BUSCAVEL, termo)


def _condicoes(filtro: FiltroCatalogo) -> list[ColumnElement[bool]]:
    condicoes: list[ColumnElement[bool]] = [_A_VENDA]
    termo = (filtro.termo or "").strip()
    if termo:
        condicoes.append(condicao_de_busca(termo))
    if filtro.categoria_id is not None:
        da_categoria = produtos.c.categoria_id == filtro.categoria_id
        ligadas = filtro.subcategorias_da_categoria
        condicoes.append(
            or_(da_categoria, produtos.c.subcategoria_id.in_(ligadas)) if ligadas else da_categoria
        )
    if filtro.subcategorias is not None:
        condicoes.append(
            produtos.c.subcategoria_id.in_(filtro.subcategorias)
            if filtro.subcategorias
            else false()
        )
    if filtro.promocao:
        condicoes.append(condicao_de_promocao())
    return condicoes


def condicao_de_promocao() -> ColumnElement[bool]:
    """RN-13a: selo com "promo", sem caixa e sem acento (igual a selo_em_promocao)."""
    return func.dogmania_normalizar(func.coalesce(produtos.c.selo, "")).like(f"%{TRECHO_PROMOCAO}%")


def _ordenacao(ordem: OrdemCatalogo) -> tuple[Any, ...]:
    """RN-48; o desempate igual ao do adaptador em memória deixa a paginação estável."""
    if ordem is OrdemCatalogo.MENOR_PRECO:
        return (produtos.c.preco.asc(), produtos.c.criado_em.desc(), produtos.c.id.asc())
    if ordem is OrdemCatalogo.MAIOR_PRECO:
        return (produtos.c.preco.desc(), produtos.c.criado_em.desc(), produtos.c.id.asc())
    if ordem is OrdemCatalogo.NOME:
        nome = func.dogmania_normalizar(produtos.c.nome).collate("C")
        return (nome.asc(), produtos.c.id.asc())
    return (produtos.c.criado_em.desc(), produtos.c.id.asc())


def _consulta_da_pagina(filtro: FiltroCatalogo) -> Select[Any]:
    """Página e total no mesmo snapshot: ``count(*) OVER ()`` vem em cada linha."""
    pedido = filtro.pagina
    return (
        select(produtos, func.count().over().label("total_filtrado"))
        .where(and_(*_condicoes(filtro)))
        .order_by(*_ordenacao(filtro.ordem))
        .limit(pedido.tamanho)
        .offset(pedido.deslocamento)
    )


def _consulta_do_total(filtro: FiltroCatalogo) -> Select[Any]:
    return select(func.count()).select_from(produtos).where(and_(*_condicoes(filtro)))


class CatalogoPublicoSql(CatalogoPublicoPort):
    """Abre uma conexão curta por consulta; erros sobem para o caso de uso (vira 503)."""

    def __init__(self, motor: Engine) -> None:
        self._motor = motor

    def _listar(self, consulta: Select[Any]) -> list[Produto]:
        with self._motor.connect() as conexao:
            return [m.produto_de(linha) for linha in conexao.execute(consulta).all()]

    def buscar(self, filtro: FiltroCatalogo) -> Pagina[Produto]:
        pedido = filtro.pagina
        with self._motor.connect() as conexao:
            if pedido.deslocamento > DESLOCAMENTO_MAXIMO:
                # Página absurda (RN-48): sem OFFSET, só o total, para responder 200 vazio.
                total = int(conexao.execute(_consulta_do_total(filtro)).scalar_one())
                return Pagina(itens=[], total=total, pedido=pedido)
            linhas = conexao.execute(_consulta_da_pagina(filtro)).all()
            if linhas:
                total = int(linhas[0].total_filtrado)
            else:
                # Página além do fim: o total vem de uma contagem própria.
                total = int(conexao.execute(_consulta_do_total(filtro)).scalar_one())
        return Pagina(itens=[m.produto_de(linha) for linha in linhas], total=total, pedido=pedido)

    def obter_a_venda(self, produto_id: UUID) -> Produto | None:
        encontrados = self._listar(select(produtos).where(_A_VENDA, produtos.c.id == produto_id))
        return encontrados[0] if encontrados else None

    def relacionados(self, produto: Produto, limite: int = 4) -> list[Produto]:
        return self._listar(
            select(produtos)
            .where(
                _A_VENDA,
                produtos.c.categoria_id == produto.categoria_id,
                produtos.c.id != produto.id,
            )
            .order_by(*_MAIS_RECENTES)
            .limit(limite)
        )

    def destaques(self, limite: int = 4) -> list[Produto]:
        return self._listar(
            select(produtos).where(_A_VENDA).order_by(*_MAIS_RECENTES).limit(limite)
        )
