"""Tradução das violações do banco para regras (ADR-005 2.4): 409, nunca 500/503."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from sqlalchemy.exc import IntegrityError

from dogmania.adapters.outbound.sqlalchemy.repositorios import (
    TRAVA_ESCRITA_TAXONOMIA,
    traduzir_violacao,
)
from dogmania.domain.erros import RegraVioladaError


def _erro(restricao: str | None) -> IntegrityError:
    orig = SimpleNamespace(diag=SimpleNamespace(constraint_name=restricao))
    return IntegrityError("stmt", {}, orig)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("restricao", "contexto", "codigo"),
    [
        ("uq_categorias_nome_sem_caixa", None, "categoria_duplicada"),
        ("uq_subcategorias_nome_por_categoria", None, "subcategoria_duplicada"),
        ("fk_produtos_subcategoria_id", "subcategoria", "subcategoria_com_produtos"),
        ("fk_produtos_categoria_id", "categoria", "categoria_com_produtos"),
        ("fk_produtos_subcategoria_id", "categoria", "categoria_com_produtos"),
    ],
)
def test_restricao_conhecida_vira_regra(restricao: str, contexto: str | None, codigo: str) -> None:
    traduzido = traduzir_violacao(_erro(restricao), contexto)  # type: ignore[arg-type]
    assert isinstance(traduzido, RegraVioladaError)
    assert traduzido.codigo == codigo
    if codigo.endswith("com_produtos"):
        assert "Mova os produtos" in traduzido.mensagem


@pytest.mark.parametrize("restricao", [None, "ck_produtos_preco_faixa"])
def test_outra_violacao_segue_como_esta(restricao: str | None) -> None:
    erro = _erro(restricao)
    assert traduzir_violacao(erro, "subcategoria") is erro


def test_fk_de_produto_sem_contexto_de_exclusao_nao_vira_regra() -> None:
    erro = _erro("fk_produtos_subcategoria_id")
    assert traduzir_violacao(erro, None) is erro


def test_sem_diag_nao_quebra() -> None:
    erro = IntegrityError("stmt", {}, Exception("x"))
    assert traduzir_violacao(erro, None) is erro


def test_constante_da_trava_cabe_em_bigint() -> None:
    assert 0 < TRAVA_ESCRITA_TAXONOMIA < 2**63
