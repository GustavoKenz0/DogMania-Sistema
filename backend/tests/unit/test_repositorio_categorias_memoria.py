"""Repositório de categorias em memória: mesmo comportamento do SQL (ADR-005 2.4 e 2.7)."""

from __future__ import annotations

import pytest

from dogmania.adapters.outbound.memoria import BancoEmMemoria
from dogmania.adapters.outbound.memoria.repositorios import CategoriaRepositoryEmMemoria
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import NomeCategoria, NomeSubcategoria

CAES = id_categoria_inicial("Cães")
RACOES = id_categoria_inicial("Rações")
RACAO_CAES = id_subcategoria_inicial("Cães", "Ração")
PARA_CAES = id_subcategoria_inicial("Rações", "Ração para cães")
BELEZA_CAES = id_subcategoria_inicial("Cães", "Beleza e Limpeza")


@pytest.fixture
def repo() -> CategoriaRepositoryEmMemoria:
    return CategoriaRepositoryEmMemoria(BancoEmMemoria.com_taxonomia_inicial())


def _ligadas(repo: CategoriaRepositoryEmMemoria, sub_id: object) -> set[object]:
    return next(s.ligadas_ids for c in repo.listar() for s in c.subcategorias if s.id == sub_id)


def test_leitura_devolve_copia(repo: CategoriaRepositoryEmMemoria) -> None:
    caes = repo.obter(CAES)
    assert caes is not None
    caes.renomear(NomeCategoria("Cachorros"))
    assert repo.obter(CAES).nome.valor == "Cães"  # type: ignore[union-attr]


def test_salvar_nao_apaga_subcategoria_ausente_do_objeto(
    repo: CategoriaRepositoryEmMemoria,
) -> None:
    """Objeto lido antes de outra gravação não apaga o que ela criou (ADR-005 2.7)."""
    antigo = repo.obter(CAES)
    novo = repo.obter(CAES)
    assert antigo is not None and novo is not None
    nova = novo.adicionar_subcategoria(NomeSubcategoria("Mochilas"))
    repo.salvar(novo)
    antigo.renomear(NomeCategoria("Cachorros"))
    repo.salvar(antigo)
    salvo = repo.obter(CAES)
    assert salvo is not None and salvo.possui_subcategoria(nova.id)
    assert salvo.nome.valor == "Cachorros"


def test_salvar_grava_ligacoes_nos_dois_sentidos(repo: CategoriaRepositoryEmMemoria) -> None:
    caes = repo.obter(CAES)
    assert caes is not None
    beleza = caes.subcategoria(BELEZA_CAES)
    racao = caes.subcategoria(RACAO_CAES)
    assert beleza is not None and racao is not None
    beleza.ligadas_ids.add(PARA_CAES)
    racao.ligadas_ids.discard(PARA_CAES)
    repo.salvar(caes)
    assert _ligadas(repo, PARA_CAES) == {BELEZA_CAES}


def test_remover_subcategoria_desfaz_ligacoes(repo: CategoriaRepositoryEmMemoria) -> None:
    repo.bloquear_para_escrita()  # sem efeito em memória
    repo.remover_subcategoria(PARA_CAES)
    racoes = repo.obter(RACOES)
    assert racoes is not None and not racoes.possui_subcategoria(PARA_CAES)
    assert _ligadas(repo, RACAO_CAES) == set()
    repo.remover_subcategoria(PARA_CAES)  # idempotente


def test_remover_categoria_desfaz_ligacoes(repo: CategoriaRepositoryEmMemoria) -> None:
    repo.remover(RACOES)
    assert repo.obter(RACOES) is None
    assert _ligadas(repo, RACAO_CAES) == set()
