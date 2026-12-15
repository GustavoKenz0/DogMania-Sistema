"""Composição: escolhe os adaptadores e injeta nas portas (único lugar que conhece os dois)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID

from sqlalchemy import create_engine

from dogmania.adapters.outbound.memoria import (
    BancoEmMemoria,
    SessaoAdminEmMemoria,
    UnitOfWorkEmMemoria,
)
from dogmania.adapters.outbound.relogio import RelogioDoSistema
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
from dogmania.application.ports.inbound.fundacao import ObterDadosLojaPort, VerificarProntidaoPort
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.ports.outbound.servicos import SessaoAdminPort
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort
from dogmania.application.use_cases.fundacao import ObterDadosLoja, VerificarProntidao
from dogmania.config.configuracoes import Configuracoes
from dogmania.config.loja import DADOS_LOJA
from dogmania.domain.conta import AdminAutenticado, Papel

# Conta fictícia usada pelo token de desenvolvimento até o Lote 1A.
CONTA_DESENVOLVIMENTO = AdminAutenticado(
    conta_id=UUID("00000000-0000-4000-8000-00000000d0c5"), papel=Papel.SUPER_ADMIN
)


@dataclass
class Container:
    """Dependências da aplicação. Cada lote acrescenta aqui os seus casos de uso."""

    configuracoes: Configuracoes
    relogio: RelogioPort
    uow_factory: Callable[[], UnitOfWorkPort]
    sessoes: SessaoAdminPort
    obter_dados_loja: ObterDadosLojaPort
    verificar_prontidao: VerificarProntidaoPort


def _sessoes_lote0(config: Configuracoes, relogio: RelogioPort) -> SessaoAdminPort:
    """require_admin "falso" até o Lote 1A: nega tudo, exceto o token de desenvolvimento."""
    sessoes = SessaoAdminEmMemoria()
    token = config.token_admin_desenvolvimento
    if token is not None and not config.em_producao:
        segredo = token.get_secret_value()
        sessoes.criar(
            CONTA_DESENVOLVIMENTO,
            agora=relogio.agora(),
            token=segredo,
            csrf=segredo,
            duracao=timedelta(days=3650),
        )
    return sessoes


def _montar(
    config: Configuracoes, uow_factory: Callable[[], UnitOfWorkPort], relogio: RelogioPort
) -> Container:
    return Container(
        configuracoes=config,
        relogio=relogio,
        uow_factory=uow_factory,
        sessoes=_sessoes_lote0(config, relogio),
        obter_dados_loja=ObterDadosLoja(DADOS_LOJA),
        verificar_prontidao=VerificarProntidao(uow_factory),
    )


def montar_container_em_memoria(
    config: Configuracoes, banco: BancoEmMemoria | None = None, relogio: RelogioPort | None = None
) -> Container:
    banco_usado = banco or BancoEmMemoria.com_taxonomia_inicial()
    return _montar(config, lambda: UnitOfWorkEmMemoria(banco_usado), relogio or RelogioDoSistema())


def montar_container(config: Configuracoes) -> Container:
    if config.database_url is None:
        return montar_container_em_memoria(config)
    motor = create_engine(
        config.database_url.get_secret_value(), pool_pre_ping=True, pool_size=5, max_overflow=5
    )
    return _montar(config, FabricaUnitOfWorkSql(motor), RelogioDoSistema())
