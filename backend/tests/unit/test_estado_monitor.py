"""Cópia local do estado do monitor em arquivo (F15 · RN-40 · ADR-010)."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path
from uuid import uuid4

import pytest

from dogmania.adapters.outbound.estado_monitor import EstadoLocalEmArquivo
from dogmania.application.ports.outbound.monitoramento import EstadoLocal
from dogmania.domain.monitoramento import Componente, Evento, Situacao, TipoEvento
from tests.fabricas import AGORA


def test_ida_e_volta(tmp_path: Path) -> None:
    arquivo = tmp_path / "monitor.json"
    estado = EstadoLocal(
        [
            Situacao(Componente.SITE, AGORA, True, 4, AGORA + timedelta(minutes=1), AGORA),
            Situacao.nova(Componente.BANCO, AGORA),
        ],
        [Evento(uuid4(), TipoEvento.FALHA, Componente.SITE, AGORA, "Site fora do ar: x", True)],
    )
    EstadoLocalEmArquivo(arquivo).guardar(estado)
    assert EstadoLocalEmArquivo(arquivo).ler() == estado
    assert [p.name for p in tmp_path.iterdir()] == ["monitor.json"]


@pytest.mark.parametrize("texto", ["", "{", "[]", "{}", '{"situacoes": [{}], "pendentes": []}'])
def test_arquivo_estragado_nao_impede_o_monitor(tmp_path: Path, texto: str) -> None:
    arquivo = tmp_path / "monitor.json"
    arquivo.write_text(texto, encoding="utf-8")
    assert EstadoLocalEmArquivo(arquivo).ler() is None


def test_sem_arquivo_ou_sem_pasta(tmp_path: Path) -> None:
    local = EstadoLocalEmArquivo(tmp_path / "nao-existe" / "monitor.json")
    assert local.ler() is None
    local.guardar(EstadoLocal([], []))  # só registra no log
