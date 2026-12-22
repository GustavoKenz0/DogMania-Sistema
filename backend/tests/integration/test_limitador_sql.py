"""Limite de tentativas no banco (RF-COM-03, ADR-012): igual ao da memória, mas compartilhado."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import Engine, func, select

from dogmania.adapters.outbound.memoria import LimitadorTentativasEmMemoria
from dogmania.adapters.outbound.sqlalchemy.limitador import RETENCAO, LimitadorTentativasSql
from dogmania.adapters.outbound.sqlalchemy.tabelas import tentativas
from dogmania.application.ports.outbound.acesso import JanelaLimite, LimitadorTentativasPort

AGORA = datetime(2026, 12, 22, 12, 0, tzinfo=UTC)
REGRA = JanelaLimite(3, timedelta(minutes=5))


@pytest.fixture(params=["sql", "memoria"])
def limitador(request: pytest.FixtureRequest) -> LimitadorTentativasPort:
    if request.param == "memoria":
        return LimitadorTentativasEmMemoria()
    return LimitadorTentativasSql(request.getfixturevalue("banco_limpo"))


def test_janela_deslizante(limitador: LimitadorTentativasPort) -> None:
    for minuto in range(3):
        assert limitador.espera("ip:a", REGRA, AGORA) is None
        limitador.registrar("ip:a", REGRA, AGORA + timedelta(minutes=minuto))
    aos_3 = AGORA + timedelta(minutes=3)
    assert limitador.espera("ip:a", REGRA, aos_3) == timedelta(minutes=2)
    assert limitador.espera("ip:b", REGRA, aos_3) is None
    assert limitador.espera("ip:a", REGRA, AGORA + timedelta(minutes=5)) is None


def test_limpar_libera_so_a_chave(limitador: LimitadorTentativasPort) -> None:
    for chave in ("a", "b"):
        for _ in range(3):
            limitador.registrar(chave, REGRA, AGORA)
    limitador.limpar("a")
    assert limitador.espera("a", REGRA, AGORA) is None
    assert limitador.espera("b", REGRA, AGORA) == REGRA.janela


def test_instancias_diferentes_dividem_a_contagem(banco_limpo: Engine) -> None:
    for _ in range(3):
        LimitadorTentativasSql(banco_limpo).registrar("ip:a", REGRA, AGORA)
    assert LimitadorTentativasSql(banco_limpo).espera("ip:a", REGRA, AGORA) == REGRA.janela


def test_guarda_so_o_resumo_e_apaga_o_antigo(banco_limpo: Engine) -> None:
    limitador = LimitadorTentativasSql(banco_limpo)
    limitador.registrar("email:pessoa@exemplo.com", REGRA, AGORA)
    limitador.registrar("outra", REGRA, AGORA + RETENCAO + timedelta(seconds=1))
    with banco_limpo.connect() as conexao:
        assert conexao.execute(select(func.count()).select_from(tentativas)).scalar() == 1
        assert "exemplo" not in str(conexao.execute(select(tentativas.c.chave)).scalars().all())
