"""Portas para serviços externos: arquivos, e-mail e sessão administrativa."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from dogmania.domain.conta import AdminAutenticado


class FormatoImagem(StrEnum):
    WEBP = "webp"


class ArmazenamentoImagemPort(ABC):
    """Guarda imagens já validadas e regravadas em WebP (ADR-001; F13 no Lote 2B)."""

    @abstractmethod
    def salvar(self, conteudo: bytes, formato: FormatoImagem) -> str:
        """Devolve a chave relativa (ex.: ``produtos/<uuid>.webp``)."""

    @abstractmethod
    def existe(self, chave: str) -> bool:
        """Chave malformada ou sem arquivo: ``False``."""

    @abstractmethod
    def remover(self, chave: str) -> None: ...

    @abstractmethod
    def url_publica(self, chave: str) -> str: ...


class ProcessadorImagemPort(ABC):
    """Confere o arquivo pelo conteúdo e o regrava (RN-14, ADR-008 2.5)."""

    @abstractmethod
    def regravar(self, conteudo: bytes) -> bytes:
        """Devolve um WebP novo, sem metadados. Levanta ``ValorInvalido("arquivo", ...)`` se o
        conteúdo não for JPG, PNG ou WebP válido."""


@dataclass(frozen=True, slots=True)
class MensagemEmail:
    destinatario: str
    assunto: str
    corpo_texto: str


class NotificadorEmailPort(ABC):
    """RN-40 e recuperação de senha. O destinatário dos alertas vem de configuração."""

    @abstractmethod
    def enviar(self, mensagem: MensagemEmail) -> None:
        """Levanta ``FalhaEnvioEmail`` se o provedor recusar ou não responder."""


class FalhaEnvioEmail(Exception):
    pass


@dataclass(frozen=True, slots=True)
class SessaoCriada:
    """``token`` vai só no cookie HttpOnly; ``csrf`` vai para a tela (cabeçalho X-CSRF-Token)."""

    token: str
    csrf: str
    expira_em: datetime


@dataclass(frozen=True, slots=True)
class SessaoAtiva:
    """Sessão conferida no servidor, já com a expiração renovada pela atividade (RN-44)."""

    admin: AdminAutenticado
    csrf: str
    expira_em: datetime


class SessaoAdminPort(ABC):
    """Sessões no servidor (ADR-001 2.3, ADR-003 2.1). O token nunca é guardado em claro."""

    @abstractmethod
    def criar(self, admin: AdminAutenticado, agora: datetime) -> SessaoCriada: ...

    @abstractmethod
    def obter(self, token: str, agora: datetime) -> SessaoAtiva | None:
        """Sessão aberta, não vencida e de conta ativa → renova a expiração e devolve.

        Qualquer outra situação → ``None``. Falha de infraestrutura levanta exceção (não é
        o mesmo que sessão inválida)."""

    def validar(self, token: str, agora: datetime) -> AdminAutenticado | None:
        sessao = self.obter(token, agora)
        return sessao.admin if sessao else None

    @abstractmethod
    def csrf_confere(self, token: str, csrf: str) -> bool:
        """Proteção CSRF das rotas de escrita (comparação em tempo constante)."""

    @abstractmethod
    def encerrar(self, token: str) -> None: ...

    @abstractmethod
    def encerrar_da_conta(self, conta_id: UUID) -> None:
        """Encerra todas as sessões abertas da conta (troca de senha, desativação)."""
