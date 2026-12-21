"""Portas de entrada do histórico de alterações (F14 · Lote 2C · RN-38 · ADR-009)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from dogmania.application.ports.outbound.paginacao import TAMANHO_PAGINA_PADRAO
from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria


@dataclass(frozen=True, slots=True)
class ConsultaHistorico:
    """RN-38: período, tipo de ação e produto ou categoria. Datas sempre com fuso."""

    inicio: datetime | None = None
    fim: datetime | None = None
    acao: AcaoAuditoria | None = None
    tipo_item: TipoItemAuditoria | None = None
    item_id: UUID | None = None
    pagina: int = 1
    tamanho: int = TAMANHO_PAGINA_PADRAO


@dataclass(frozen=True, slots=True)
class PaginaHistorico:
    itens: list[RegistroAuditoria]
    total: int
    pagina: int
    tamanho: int
    total_paginas: int


class ConsultarHistoricoPort(ABC):
    @abstractmethod
    def executar(self, consulta: ConsultaHistorico) -> PaginaHistorico:
        """Só os últimos 14 dias, mais recentes primeiro. Só leitura: não há porta de escrita."""


class ExpurgarAuditoriaPort(ABC):
    @abstractmethod
    def executar(self) -> int:
        """Apaga os registros com mais de 14 dias pelo ``RelogioPort``. Devolve quantos."""
