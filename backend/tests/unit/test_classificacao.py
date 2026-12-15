"""RN-12: contrato da classificação compartilhada usado pelos Lotes 1B e 1C."""

from uuid import uuid4

from dogmania.domain.classificacao import subcategorias_equivalentes
from dogmania.domain.taxonomia_inicial import montar_categorias_iniciais


def _sub(categorias, categoria: str, nome: str):  # type: ignore[no-untyped-def]
    cat = next(c for c in categorias if c.nome.valor == categoria)
    return next(s for s in cat.subcategorias if s.nome.valor == nome)


def test_liga_nos_dois_sentidos() -> None:
    categorias = montar_categorias_iniciais()
    racao_caes = _sub(categorias, "Cães", "Ração")
    secao = _sub(categorias, "Rações", "Ração para cães")
    assert subcategorias_equivalentes(categorias, racao_caes.id) == {racao_caes.id, secao.id}
    assert subcategorias_equivalentes(categorias, secao.id) == {racao_caes.id, secao.id}


def test_sem_ligacao_e_so_ela_mesma() -> None:
    categorias = montar_categorias_iniciais()
    shampoo = _sub(categorias, "Higiene", "Shampoos e Condicionadores")
    assert subcategorias_equivalentes(categorias, shampoo.id) == {shampoo.id}


def test_inexistente_e_vazio() -> None:
    assert subcategorias_equivalentes(montar_categorias_iniciais(), uuid4()) == set()
