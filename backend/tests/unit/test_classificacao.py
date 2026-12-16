"""RN-12: contrato da classificação compartilhada usado pelos Lotes 1B e 1C (ADR-005)."""

from uuid import uuid4

from dogmania.domain.categoria import Categoria, ligar
from dogmania.domain.classificacao import (
    subcategorias_equivalentes,
    subcategorias_ligadas_a_categoria,
)
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, montar_categorias_iniciais
from dogmania.domain.valores import NomeCategoria, NomeSubcategoria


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


def test_varias_ligacoes_e_sem_propagacao() -> None:
    """Uma subcategoria pode ter várias ligações; a ligada da ligada não entra."""
    categorias = montar_categorias_iniciais()
    shampoo = _sub(categorias, "Higiene", "Shampoos e Condicionadores")
    beleza_caes = _sub(categorias, "Cães", "Beleza e Limpeza")
    beleza_gatos = _sub(categorias, "Gatos", "Beleza e Limpeza")
    escovas = _sub(categorias, "Higiene", "Escovas e Pentes")
    ligar(shampoo, beleza_caes)
    ligar(shampoo, beleza_gatos)
    ligar(escovas, beleza_caes)
    assert subcategorias_equivalentes(categorias, shampoo.id) == {
        shampoo.id,
        beleza_caes.id,
        beleza_gatos.id,
    }
    assert subcategorias_equivalentes(categorias, beleza_caes.id) == {
        beleza_caes.id,
        shampoo.id,
        escovas.id,
    }


def test_ligacao_gravada_so_de_um_lado_vale_nos_dois() -> None:
    """Robustez: o resultado não depende de a ligação estar espelhada nas duas pontas."""
    caes = Categoria.nova(NomeCategoria("Cães"), ordem=1)
    racoes = Categoria.nova(NomeCategoria("Rações"), ordem=2)
    a = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
    b = racoes.adicionar_subcategoria(NomeSubcategoria("Ração para cães"))
    b.ligadas_ids.add(a.id)
    assert subcategorias_equivalentes([caes, racoes], a.id) == {a.id, b.id}
    assert subcategorias_equivalentes([caes, racoes], b.id) == {a.id, b.id}


def test_ligadas_a_categoria_da_secao_geral() -> None:
    """Rações inclui as subcategorias de animal ligadas às suas seções (filtro por categoria)."""
    categorias = montar_categorias_iniciais()
    ligadas = subcategorias_ligadas_a_categoria(categorias, id_categoria_inicial("Rações"))
    assert _sub(categorias, "Cães", "Ração").id in ligadas
    assert _sub(categorias, "Gatos", "Petiscos").id in ligadas
    assert len(ligadas) == 9
    assert all(
        s.id not in ligadas for c in categorias if c.nome.valor == "Rações" for s in c.subcategorias
    )


def test_ligadas_a_categoria_do_animal() -> None:
    categorias = montar_categorias_iniciais()
    ligadas = subcategorias_ligadas_a_categoria(categorias, id_categoria_inicial("Cães"))
    assert _sub(categorias, "Rações", "Ração para cães").id in ligadas
    assert _sub(categorias, "Brinquedos", "Brinquedos para cães").id in ligadas
    assert _sub(categorias, "Higiene", "Tapetes, Fraldas e Banheiros").id in ligadas
    assert len(ligadas) == 4


def test_ligadas_a_categoria_ignora_ligacao_interna() -> None:
    caes = Categoria.nova(NomeCategoria("Cães"), ordem=1)
    a = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
    b = caes.adicionar_subcategoria(NomeSubcategoria("Petiscos"))
    ligar(a, b)
    assert subcategorias_ligadas_a_categoria([caes], caes.id) == set()
    assert subcategorias_equivalentes([caes], a.id) == {a.id, b.id}


def test_ligadas_a_categoria_inexistente_e_vazio() -> None:
    assert subcategorias_ligadas_a_categoria(montar_categorias_iniciais(), uuid4()) == set()
