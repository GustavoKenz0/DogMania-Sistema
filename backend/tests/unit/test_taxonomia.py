"""Taxonomia inicial (regras de negócio, seção 8) e ligações compartilhadas (RN-12)."""

from dogmania.domain.taxonomia_inicial import (
    TAXONOMIA_INICIAL,
    ligacoes_iniciais,
    montar_categorias_iniciais,
)

CATEGORIAS = [
    "Cães",
    "Gatos",
    "Pássaros",
    "Peixes",
    "Outros Pets",
    "Rações",
    "Higiene",
    "Brinquedos",
]


def test_oito_categorias_na_ordem_das_regras() -> None:
    assert [c.nome for c in TAXONOMIA_INICIAL] == CATEGORIAS


def test_quantidade_de_subcategorias_por_categoria() -> None:
    quantidades = {c.nome: len(c.subcategorias) for c in TAXONOMIA_INICIAL}
    assert quantidades == {
        "Cães": 13,
        "Gatos": 12,
        "Pássaros": 8,
        "Peixes": 9,
        "Outros Pets": 9,
        "Rações": 9,
        "Higiene": 9,
        "Brinquedos": 4,
    }


def test_montagem_gera_ids_estaveis_e_ligacoes_validas() -> None:
    primeira = montar_categorias_iniciais()
    segunda = montar_categorias_iniciais()
    assert [c.id for c in primeira] == [c.id for c in segunda]
    por_id = {s.id: (c, s) for c in primeira for s in c.subcategorias}
    pares = ligacoes_iniciais()
    assert len(pares) == 18, "ADR-002 2.6: 18 ligações na semente"
    for geral_id, animal_id in pares:
        categoria_geral, geral = por_id[geral_id]
        categoria_animal, animal = por_id[animal_id]
        assert categoria_geral.nome.valor in CATEGORIAS[5:]
        assert categoria_animal.nome.valor in CATEGORIAS[:5]
        assert animal_id in geral.ligadas_ids and geral_id in animal.ligadas_ids


def test_racao_para_caes_ligada_a_caes_racao() -> None:
    categorias = {c.nome.valor: c for c in montar_categorias_iniciais()}
    racao_caes = next(s for s in categorias["Cães"].subcategorias if s.nome.valor == "Ração")
    para_caes = next(
        s for s in categorias["Rações"].subcategorias if s.nome.valor == "Ração para cães"
    )
    assert para_caes.ligadas_ids == {racao_caes.id}
    assert racao_caes.ligadas_ids == {para_caes.id}


def test_secoes_gerais_sem_ligacao_ficam_proprias() -> None:
    categorias = {c.nome.valor: c for c in montar_categorias_iniciais()}
    shampoos = next(
        s
        for s in categorias["Higiene"].subcategorias
        if s.nome.valor == "Shampoos e Condicionadores"
    )
    assert shampoos.ligadas_ids == set()
