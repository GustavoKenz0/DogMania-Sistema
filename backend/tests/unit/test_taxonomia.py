"""Taxonomia inicial (regras de negócio, seção 8) e associações compartilhadas (RN-12)."""

from dogmania.domain.taxonomia_inicial import TAXONOMIA_INICIAL, montar_categorias_iniciais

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


def test_montagem_gera_ids_estaveis_e_associacoes_validas() -> None:
    primeira = montar_categorias_iniciais()
    segunda = montar_categorias_iniciais()
    assert [c.id for c in primeira] == [c.id for c in segunda]
    por_id = {s.id: (c, s) for c in primeira for s in c.subcategorias}
    associadas = [s for c in primeira for s in c.subcategorias if s.associada_a_id]
    assert associadas, "Rações, Higiene e Brinquedos precisam de associações explícitas"
    for sub in associadas:
        assert sub.associada_a_id is not None
        categoria_alvo, _ = por_id[sub.associada_a_id]
        assert categoria_alvo.id != sub.categoria_id
        assert categoria_alvo.nome.valor in CATEGORIAS[:5]


def test_racao_para_caes_aponta_para_caes_racao() -> None:
    categorias = {c.nome.valor: c for c in montar_categorias_iniciais()}
    racao_caes = next(s for s in categorias["Cães"].subcategorias if s.nome.valor == "Ração")
    para_caes = next(
        s for s in categorias["Rações"].subcategorias if s.nome.valor == "Ração para cães"
    )
    assert para_caes.associada_a_id == racao_caes.id


def test_secoes_gerais_sem_associacao_ficam_proprias() -> None:
    categorias = {c.nome.valor: c for c in montar_categorias_iniciais()}
    shampoos = next(
        s
        for s in categorias["Higiene"].subcategorias
        if s.nome.valor == "Shampoos e Condicionadores"
    )
    assert shampoos.associada_a_id is None
