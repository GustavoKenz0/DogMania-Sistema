"""Integração com PostgreSQL real. Sem DOGMANIA_TEST_DATABASE_URL os testes são pulados
localmente; no CI a variável é obrigatória (DOGMANIA_EXIGIR_BANCO=1) e a falta reprova."""

from __future__ import annotations

import os
from collections.abc import Iterator

import pytest
from sqlalchemy import Engine, create_engine

from dogmania.adapters.outbound.sqlalchemy.migracoes import aplicar_migracoes, desfazer_migracoes

URL = os.environ.get("DOGMANIA_TEST_DATABASE_URL")


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:
        if "integration" in str(item.path):
            item.add_marker(pytest.mark.integracao)


@pytest.fixture(scope="session")
def motor() -> Iterator[Engine]:
    if not URL:
        if os.environ.get("DOGMANIA_EXIGIR_BANCO") == "1":
            pytest.fail("DOGMANIA_TEST_DATABASE_URL é obrigatória no CI")
        pytest.skip("defina DOGMANIA_TEST_DATABASE_URL para rodar a integração")
    engine = create_engine(URL)
    yield engine
    engine.dispose()


@pytest.fixture
def banco_limpo(motor: Engine) -> Engine:
    """Cada teste começa do zero: desfaz e reaplica as migrações (testa as duas direções)."""
    desfazer_migracoes(motor.url.render_as_string(hide_password=False))
    aplicar_migracoes(motor.url.render_as_string(hide_password=False))
    return motor
