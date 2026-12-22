"""De quem é cada tentativa de login (RF-COM-03) conforme a hospedagem (ADR-012)."""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from dogmania.adapters.inbound.http.app import criar_app
from dogmania.adapters.outbound.memoria import BancoEmMemoria, RelogioFixo
from dogmania.bootstrap import montar_container_em_memoria
from dogmania.config.configuracoes import Configuracoes
from tests.fabricas import AGORA


def _cliente(**config: Any) -> TestClient:
    container = montar_container_em_memoria(
        Configuracoes(ambiente="teste", **config),
        banco=BancoEmMemoria.com_taxonomia_inicial(),
        relogio=RelogioFixo(AGORA),
    )
    return TestClient(criar_app(container), raise_server_exceptions=False)


def _tentar(cliente: TestClient, n: int, ip: str | None) -> int:
    """Cada tentativa usa um e-mail diferente: só o limite por IP pode barrar."""
    return cliente.post(
        "/api/admin/sessao",
        json={"email": f"pessoa{n}@exemplo.com", "senha": "senha-errada-123"},
        headers={"X-Forwarded-For": ip} if ip is not None else {},
    ).status_code


class TestCabecalhoConfiavel:
    def test_limite_de_um_visitante_nao_barra_outro(self) -> None:
        cliente = _cliente(cabecalho_ip="x-forwarded-for")
        assert {_tentar(cliente, n, "203.0.113.7") for n in range(10)} == {401}
        assert _tentar(cliente, 10, "203.0.113.7") == 429
        assert _tentar(cliente, 11, "203.0.113.8") == 401

    def test_cabecalho_ausente_ou_invalido_nao_escapa_do_limite(self) -> None:
        cliente = _cliente(cabecalho_ip="x-forwarded-for")
        ruins = [None, "", "abc", "1.2.3.4, 5.6.7.8", "999.1.1.1"]
        assert {_tentar(cliente, n, ruins[n % 5]) for n in range(10)} == {401}
        assert _tentar(cliente, 10, "outro-valor") == 429


class TestSemCabecalhoConfiavel:
    def test_visitante_nao_escolhe_o_proprio_ip(self) -> None:
        cliente = _cliente()
        assert {_tentar(cliente, n, f"203.0.113.{n}") for n in range(10)} == {401}
        assert _tentar(cliente, 10, "203.0.113.99") == 429
