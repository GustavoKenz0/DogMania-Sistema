"""Portas do acesso administrativo (F07 · Lote 1A, ADR-003)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from dogmania.domain.conta import ContaAdmin, EmailConta


class ContaAdminRepositoryPort(ABC):
    """Contas administrativas, dentro da UnitOfWork."""

    @abstractmethod
    def obter(self, conta_id: UUID) -> ContaAdmin | None: ...

    @abstractmethod
    def obter_por_email(self, email: EmailConta) -> ContaAdmin | None:
        """Sem diferenciar maiúsculas e minúsculas."""

    @abstractmethod
    def adicionar(self, conta: ContaAdmin) -> None: ...

    @abstractmethod
    def salvar(self, conta: ContaAdmin) -> None:
        """Grava senha (hash), papel e se está ativa."""


class RecuperacaoSenhaRepositoryPort(ABC):
    """Links de recuperação de uso único. Só o hash do token é guardado."""

    @abstractmethod
    def registrar(
        self, conta_id: UUID, token_hash: str, criada_em: datetime, expira_em: datetime
    ) -> None:
        """Invalida os links ainda abertos da conta e guarda o novo."""

    @abstractmethod
    def consumir(self, token_hash: str, agora: datetime) -> UUID | None:
        """Marca o link como usado e devolve a conta; ``None`` se inválido, usado ou vencido."""


class HasherSenhaPort(ABC):
    @abstractmethod
    def gerar(self, senha: str) -> str: ...

    @abstractmethod
    def conferir(self, senha_hash: str, senha: str) -> bool:
        """Nunca levanta exceção por hash malformado: só devolve ``False``."""

    @abstractmethod
    def precisa_refazer(self, senha_hash: str) -> bool:
        """O hash foi feito com parâmetros antigos e deve ser refeito no próximo login."""


@dataclass(frozen=True, slots=True)
class JanelaLimite:
    """No máximo ``limite`` registros dentro de ``janela`` (janela deslizante)."""

    limite: int
    janela: timedelta


class LimitadorTentativasPort(ABC):
    """Contagem de tentativas por chave (IP, e-mail). RF-COM-03, RNF-14."""

    @abstractmethod
    def espera(self, chave: str, regra: JanelaLimite, agora: datetime) -> timedelta | None:
        """Quanto falta para liberar, ou ``None`` se ainda há tentativas disponíveis."""

    @abstractmethod
    def registrar(self, chave: str, regra: JanelaLimite, agora: datetime) -> None: ...

    @abstractmethod
    def limpar(self, chave: str) -> None: ...
