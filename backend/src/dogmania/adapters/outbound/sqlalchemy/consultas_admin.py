"""Lista de produtos do painel no PostgreSQL (F08 · Lote 2A · ADR-007). Só leitura, só consultas
parametrizadas.

- Busca por nome **ou** categoria (RN-36), sem caixa e sem acento, com ``dogmania_normalizar``.
- Filtro Todos / À venda / Sem estoque e aba Em promoção (RN-13a).
- Contagens dentro da busca, ignorando filtro e aba (decisão do tech-lead, 16/12/2026).
- Página, total e contagens lidos no mesmo instante (REPEATABLE READ, só leitura).

Sem índice novo: o painel tem poucos produtos (ADR-007, 2.3).
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import ColumnElement, Engine, Select, func, or_, select

from dogmania.adapters.outbound.sqlalchemy import mapeamento as m
from dogmania.adapters.outbound.sqlalchemy.catalogo import (
    DESLOCAMENTO_MAXIMO,
    condicao_de_promocao,
    contem_termo,
)
from dogmania.adapters.outbound.sqlalchemy.tabelas import categorias, produtos
from dogmania.application.ports.outbound.consultas import (
    ConsultaProdutosAdminPort,
    ContagemProdutos,
    FiltroProdutosAdmin,
    ResultadoProdutosAdmin,
)
from dogmania.application.ports.outbound.paginacao import Pagina
from dogmania.domain.valores import Disponibilidade

_COM_CATEGORIA = produtos.join(categorias, produtos.c.categoria_id == categorias.c.id)
_NOME = func.dogmania_normalizar(produtos.c.nome)
_CATEGORIA = func.dogmania_normalizar(categorias.c.nome)
# Uma consulta lenta não prende a conexão; o painel recebe 503 e tenta de novo.
LIMITE_DA_CONSULTA = "5s"
_A_VENDA = produtos.c.disponibilidade == Disponibilidade.A_VENDA.value
# Mais recentes primeiro; o id desempata como no adaptador em memória (paginação estável).
_ORDEM = (produtos.c.criado_em.desc(), produtos.c.id.desc())


def _da_busca(filtro: FiltroProdutosAdmin) -> list[ColumnElement[bool]]:
    termo = (filtro.termo or "").strip()
    # RN-36: nome **ou** categoria, igual ao adaptador em memória.
    return [or_(contem_termo(_NOME, termo), contem_termo(_CATEGORIA, termo))] if termo else []


def _do_filtro(filtro: FiltroProdutosAdmin) -> list[ColumnElement[bool]]:
    condicoes = _da_busca(filtro)
    if filtro.disponibilidade is not None:
        condicoes.append(produtos.c.disponibilidade == filtro.disponibilidade.value)
    if filtro.promocao:
        condicoes.append(condicao_de_promocao())
    return condicoes


def _consulta_da_contagem(filtro: FiltroProdutosAdmin) -> Select[int, int, int]:
    return (
        select(
            func.count().label("todos"),
            func.count().filter(_A_VENDA).label("a_venda"),
            func.count().filter(condicao_de_promocao()).label("promocao"),
        )
        .select_from(_COM_CATEGORIA)
        .where(*_da_busca(filtro))
    )


def _consulta_da_pagina(filtro: FiltroProdutosAdmin) -> Select[Any]:
    pedido = filtro.pagina
    return (
        select(produtos, func.count().over().label("total_filtrado"))
        .select_from(_COM_CATEGORIA)
        .where(*_do_filtro(filtro))
        .order_by(*_ORDEM)
        .limit(pedido.tamanho)
        .offset(pedido.deslocamento)
    )


def _consulta_do_total(filtro: FiltroProdutosAdmin) -> Select[Any]:
    return select(func.count()).select_from(_COM_CATEGORIA).where(*_do_filtro(filtro))


class ConsultaProdutosAdminSql(ConsultaProdutosAdminPort):
    """Abre uma conexão curta por consulta; erros sobem para o caso de uso (vira 503)."""

    def __init__(self, motor: Engine) -> None:
        self._motor = motor

    def listar(self, filtro: FiltroProdutosAdmin) -> ResultadoProdutosAdmin:
        pedido = filtro.pagina
        with self._motor.connect() as conexao:
            conexao.execution_options(isolation_level="REPEATABLE READ", postgresql_readonly=True)
            # SET LOCAL vale só nesta transação: a conexão volta ao pool sem o limite.
            conexao.exec_driver_sql(f"SET LOCAL statement_timeout = '{LIMITE_DA_CONSULTA}'")
            contagem = conexao.execute(_consulta_da_contagem(filtro)).one()
            linhas = (
                conexao.execute(_consulta_da_pagina(filtro)).all()
                if pedido.deslocamento <= DESLOCAMENTO_MAXIMO
                else []
            )
            if linhas:
                total = int(linhas[0].total_filtrado)
            else:
                # Página além do fim (ou absurda): o total vem de uma contagem própria.
                total = int(conexao.execute(_consulta_do_total(filtro)).scalar_one())
        todos, a_venda = int(contagem.todos), int(contagem.a_venda)
        return ResultadoProdutosAdmin(
            pagina=Pagina(
                itens=[m.produto_de(linha) for linha in linhas], total=total, pedido=pedido
            ),
            contagem=ContagemProdutos(
                todos=todos,
                a_venda=a_venda,
                sem_estoque=todos - a_venda,
                promocao=int(contagem.promocao),
            ),
        )
