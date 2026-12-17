"""RN-13a / ADR-007: produto "em promoção" é o que tem selo com "promo" (sem caixa e sem acento)."""

from __future__ import annotations

import pytest
from sqlalchemy import and_, select
from sqlalchemy.dialects import postgresql

from dogmania.adapters.outbound.memoria import (
    BancoEmMemoria,
    CatalogoPublicoEmMemoria,
    ConsultaProdutosAdminEmMemoria,
)
from dogmania.adapters.outbound.sqlalchemy.catalogo import _condicoes
from dogmania.adapters.outbound.sqlalchemy.tabelas import produtos
from dogmania.application.ports.outbound.consultas import FiltroCatalogo, FiltroProdutosAdmin
from dogmania.domain.produto import Produto
from dogmania.domain.taxonomia_inicial import id_categoria_inicial
from dogmania.domain.valores import Disponibilidade, Selo, selo_em_promocao
from tests.fabricas import produto


@pytest.fixture
def banco() -> BancoEmMemoria:
    return BancoEmMemoria.com_taxonomia_inicial()


@pytest.mark.parametrize(
    ("selo", "esperado"),
    [
        ("Promoção", True),
        ("PROMOÇÃO de Natal", True),
        ("Super promo", True),
        ("Promocao", True),
        ("Novo", False),
        ("Mais vendido", False),
        ("", False),
        (None, False),
    ],
)
def test_selo_em_promocao(selo: str | None, esperado: bool) -> None:
    assert selo_em_promocao(selo) is esperado


def test_propriedade_do_selo() -> None:
    assert Selo("Promoção").em_promocao
    assert not Selo("Novo").em_promocao


def _com_selo(item: Produto, texto: str) -> Produto:
    item.selo = Selo(texto)
    return item


def _semear(banco: BancoEmMemoria) -> Produto:
    caes = banco.categorias[id_categoria_inicial("Cães")]
    promo = _com_selo(produto(caes, "Ração em promoção"), "Promoção")
    novo = _com_selo(produto(caes, "Coleira nova"), "Novo")
    sem_selo = produto(caes, "Osso")
    promo_sem_estoque = _com_selo(
        produto(caes, "Petisco", disponibilidade=Disponibilidade.SEM_ESTOQUE), "Promo"
    )
    banco.semear_produtos(promo, novo, sem_selo, promo_sem_estoque)
    return promo


def test_catalogo_publico_so_promocoes_a_venda(banco: BancoEmMemoria) -> None:
    promo = _semear(banco)
    catalogo = CatalogoPublicoEmMemoria(banco)
    assert catalogo.buscar(FiltroCatalogo(promocao=True)).itens == [promo]
    assert len(catalogo.buscar(FiltroCatalogo()).itens) == 3


def test_consulta_admin_aba_promocao_e_contagem(banco: BancoEmMemoria) -> None:
    _semear(banco)
    consulta = ConsultaProdutosAdminEmMemoria(banco)
    resultado = consulta.listar(FiltroProdutosAdmin(promocao=True))
    assert sorted(p.nome.valor for p in resultado.pagina.itens) == ["Petisco", "Ração em promoção"]
    assert resultado.contagem.promocao == 2
    assert resultado.contagem.todos == 4


def test_sql_filtra_selo_normalizado() -> None:
    def sql(filtro: FiltroCatalogo) -> str:
        consulta = select(produtos.c.id).where(and_(*_condicoes(filtro)))
        return str(consulta.compile(dialect=postgresql.dialect()))

    assert "dogmania_normalizar(coalesce(produtos.selo" in sql(FiltroCatalogo(promocao=True))
    assert "produtos.selo" not in sql(FiltroCatalogo())
