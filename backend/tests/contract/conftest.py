from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass

import pytest
from fastapi.testclient import TestClient

from dogmania.adapters.inbound.http.app import criar_app
from dogmania.adapters.outbound.memoria import BancoEmMemoria, SessaoAdminEmMemoria
from dogmania.bootstrap import Container, montar_container_em_memoria
from dogmania.config.configuracoes import Configuracoes
from tests.fabricas import ADMIN, AGORA


@dataclass
class Ambiente:
    cliente: TestClient
    container: Container
    banco: BancoEmMemoria
    token: str
    csrf: str


@pytest.fixture
def ambiente() -> Iterator[Ambiente]:
    banco = BancoEmMemoria.com_taxonomia_inicial()
    container = montar_container_em_memoria(Configuracoes(ambiente="teste"), banco=banco)
    assert isinstance(container.sessoes, SessaoAdminEmMemoria)
    sessao = container.sessoes.criar(ADMIN, AGORA)
    with TestClient(criar_app(container), raise_server_exceptions=False) as cliente:
        yield Ambiente(cliente, container, banco, sessao.token, sessao.csrf)
