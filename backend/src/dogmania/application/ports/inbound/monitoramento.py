"""Portas de entrada dos alertas operacionais (F15 · Lote 3 · RN-40 · ADR-010)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime

from dogmania.domain.monitoramento import EstadoGeral, Evento


@dataclass(frozen=True, slots=True)
class PainelAlertasVista:
    estado: EstadoGeral
    verificado_em: datetime | None
    eventos: list[Evento]


class ConsultarAlertasPort(ABC):
    @abstractmethod
    def executar(self) -> PainelAlertasVista:
        """Estado geral e os 30 eventos mais recentes. Banco fora → ``ServicoIndisponivel``."""


class VerificarSistemaPort(ABC):
    @abstractmethod
    def executar(self) -> None:
        """Um ciclo do monitor (worker, a cada minuto)."""
