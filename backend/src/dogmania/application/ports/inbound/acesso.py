"""Casos de uso do acesso administrativo (F07 · Lote 1A)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass

from dogmania.application.ports.outbound.servicos import SessaoCriada
from dogmania.domain.conta import AdminAutenticado, ContaAdmin, Papel


@dataclass(frozen=True, slots=True)
class SessaoIniciada:
    admin: AdminAutenticado
    sessao: SessaoCriada


class EntrarPort(ABC):
    @abstractmethod
    def executar(self, email: str, senha: str, origem: str) -> SessaoIniciada:
        """``origem`` é o IP de quem tenta (limite da RF-COM-03).

        Levanta ``MuitasTentativas``, ``CredenciaisInvalidas`` ou ``ServicoIndisponivel``."""


class PedirRecuperacaoSenhaPort(ABC):
    @abstractmethod
    def executar(self, email: str, origem: str) -> None:
        """Termina igual exista ou não a conta. Só levanta ``MuitasTentativas`` ou
        ``ServicoIndisponivel``."""


class RedefinirSenhaPort(ABC):
    @abstractmethod
    def executar(self, token: str, nova_senha: str) -> None:
        """Levanta ``ValorInvalido`` (senha fraca, link preservado) ou ``LinkInvalido``."""


class GerirContasAdminPort(ABC):
    """Usado só pela linha de comando (não há cadastro público de contas)."""

    @abstractmethod
    def criar(self, email: str, papel: Papel, senha: str) -> ContaAdmin: ...

    @abstractmethod
    def definir_ativa(self, email: str, *, ativa: bool) -> None: ...

    @abstractmethod
    def trocar_senha(self, email: str, senha: str) -> None: ...
