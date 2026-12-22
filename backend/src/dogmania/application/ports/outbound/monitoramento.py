"""Portas de saída dos alertas operacionais (F15 · Lote 3 · ADR-010)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime

from dogmania.domain.monitoramento import Evento, InfoBackup, Situacao


@dataclass(frozen=True, slots=True)
class ResultadoSonda:
    ok: bool
    detalhe: str = ""


class SondaSitePort(ABC):
    @abstractmethod
    def verificar(self) -> ResultadoSonda:
        """Confere os fluxos essenciais do site (RNF-22). Nunca levanta: falha vira ``ok=False``,
        com um ``detalhe`` curto, sem endereço interno."""


@dataclass(frozen=True, slots=True)
class EstadoLocal:
    situacoes: list[Situacao]
    pendentes: list[Evento]


class EstadoLocalPort(ABC):
    """Cópia do estado do monitor fora do banco. Nunca levanta: sem ela, o monitor segue."""

    @abstractmethod
    def ler(self) -> EstadoLocal | None: ...

    @abstractmethod
    def guardar(self, estado: EstadoLocal) -> None: ...


class ConsultaAlertasPort(ABC):
    """Leitura para o painel. Erros de infraestrutura sobem (o caso de uso devolve 503)."""

    @abstractmethod
    def situacoes(self) -> list[Situacao]: ...

    @abstractmethod
    def eventos_recentes(self, limite: int) -> list[Evento]:
        """Do mais recente para o mais antigo."""


class MonitoramentoRepositoryPort(ConsultaAlertasPort):
    """Estado do monitor guardado no banco. Usado pelo worker a cada minuto."""

    @abstractmethod
    def info_backup(self) -> InfoBackup:
        """Última execução do serviço de backup e o fim do último sucesso. Também serve de
        verificação do banco: se levantar, o banco está inacessível."""

    @abstractmethod
    def eventos_sem_email(self, desde: datetime) -> list[Evento]:
        """Eventos a partir de ``desde`` cujo e-mail ainda não saiu."""

    @abstractmethod
    def gravar(self, situacoes: list[Situacao], eventos: list[Evento]) -> None:
        """Numa transação: substitui as situações e insere ou atualiza os eventos (pelo id)."""
