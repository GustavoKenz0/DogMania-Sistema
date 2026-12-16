"""A semente da migração 0001 é uma cópia congelada (não importa o domínio) e precisa gerar
exatamente o que o domínio gera: mesmos ids, nomes, ordens e as 18 ligações (ADR-005 2.4)."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType

from dogmania.domain.taxonomia_inicial import ligacoes_iniciais, montar_categorias_iniciais

VERSOES = (
    Path(__file__).resolve().parents[2]
    / "src/dogmania/adapters/outbound/sqlalchemy/alembic/versions"
)


def _migracao(nome: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(f"migracao_{nome}", VERSOES / nome)
    assert spec is not None and spec.loader is not None
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def test_0001_nao_importa_o_dominio() -> None:
    texto = (VERSOES / "0001_esquema_inicial.py").read_text(encoding="utf-8")
    assert "dogmania.domain" not in texto


def test_semente_congelada_igual_ao_dominio() -> None:
    categorias, subcategorias = _migracao("0001_esquema_inicial.py")._linhas_semente()
    iniciais = montar_categorias_iniciais()
    assert categorias == [{"id": c.id, "nome": c.nome.valor, "ordem": c.ordem} for c in iniciais]
    associada = dict(ligacoes_iniciais())
    esperadas = {
        s.id: {
            "id": s.id,
            "categoria_id": s.categoria_id,
            "nome": s.nome.valor,
            "ordem": s.ordem,
            "associada_a_id": associada.get(s.id),
        }
        for c in iniciais
        for s in c.subcategorias
    }
    assert {s["id"]: s for s in subcategorias} == esperadas
    assert len(subcategorias) == 73
    # As que apontam vêm depois das apontadas (FK na mesma inserção).
    posicao = {s["id"]: i for i, s in enumerate(subcategorias)}
    for s in subcategorias:
        if s["associada_a_id"]:
            assert posicao[s["associada_a_id"]] < posicao[s["id"]]
