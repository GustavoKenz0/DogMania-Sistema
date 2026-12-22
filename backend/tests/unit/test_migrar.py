"""CLI de migrações: aplicar no Compose e desfazer no retorno de versão (ADR-010)."""

from __future__ import annotations

import pytest

from dogmania import migrar

URL = "postgresql+psycopg://u:s@h/b"


@pytest.fixture
def chamadas(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, str, str]]:
    feitas: list[tuple[str, str, str]] = []
    monkeypatch.setenv("DOGMANIA_DATABASE_URL", URL)
    monkeypatch.setattr(migrar, "aplicar_migracoes", lambda u: feitas.append(("aplicar", u, "")))
    monkeypatch.setattr(
        migrar, "desfazer_migracoes", lambda u, r: feitas.append(("desfazer", u, r))
    )
    return feitas


def test_sem_argumentos_aplica_todas(chamadas: list[tuple[str, str, str]]) -> None:
    migrar.main([])
    assert chamadas == [("aplicar", URL, "")]


def test_desfazer_ate_a_revisao(chamadas: list[tuple[str, str, str]]) -> None:
    migrar.main(["desfazer", "0004"])
    assert chamadas == [("desfazer", URL, "0004")]


@pytest.mark.parametrize("args", [["desfazer"], ["desfazer", ""], ["apagar", "0004"], ["x"]])
def test_argumentos_invalidos_nao_mexem_no_banco(
    chamadas: list[tuple[str, str, str]], args: list[str]
) -> None:
    with pytest.raises(SystemExit, match="uso"):
        migrar.main(args)
    assert chamadas == []


def test_sem_banco_nao_roda(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DOGMANIA_DATABASE_URL", raising=False)
    with pytest.raises(SystemExit, match="DOGMANIA_DATABASE_URL"):
        migrar.main([])
