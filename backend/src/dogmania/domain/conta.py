"""Conta administrativa — RN-02, RN-03, RNF-12. Limites técnicos no ADR-003."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import timedelta
from enum import StrEnum
from uuid import UUID, uuid4

from dogmania.domain.erros import ValorInvalido

EMAIL_MAX = 254
SENHA_MIN = 12
SENHA_MAX = 128
# RN-44: a sessão expira após 2 horas sem atividade.
DURACAO_SESSAO = timedelta(hours=2)

# Formato simples: um "@", sem espaços, domínio com ponto. A prova real é o e-mail chegar.
_FORMATO_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class Papel(StrEnum):
    """RN-03: os dois papéis têm exatamente as mesmas permissões; só a conta muda."""

    ADMIN = "ADMIN"
    SUPER_ADMIN = "SUPER_ADMIN"


@dataclass(frozen=True, slots=True)
class AdminAutenticado:
    """Quem está fazendo a requisição administrativa, já conferido no servidor (RN-39)."""

    conta_id: UUID
    papel: Papel


@dataclass(frozen=True, slots=True)
class EmailConta:
    """E-mail de login, sem espaços de borda e em minúsculas (comparação sem caixa)."""

    valor: str

    def __init__(self, texto: str) -> None:
        normalizado = texto.strip().lower()
        if len(normalizado) > EMAIL_MAX or not _FORMATO_EMAIL.fullmatch(normalizado):
            raise ValorInvalido("email", "Informe um e-mail válido.")
        object.__setattr__(self, "valor", normalizado)


@dataclass(frozen=True, slots=True)
class SenhaNova:
    """Senha escolhida na criação ou na troca: 12 a 128 caracteres (ADR-003, NIST 800-63B)."""

    valor: str = field(repr=False)

    def __init__(self, texto: str) -> None:
        if not texto.strip() or not SENHA_MIN <= len(texto) <= SENHA_MAX:
            raise ValorInvalido(
                "nova_senha", f"A senha precisa ter de {SENHA_MIN} a {SENHA_MAX} caracteres."
            )
        object.__setattr__(self, "valor", texto)


@dataclass(slots=True)
class ContaAdmin:
    """Conta criada só por linha de comando (não há cadastro público). Guarda só o hash."""

    id: UUID
    email: EmailConta
    senha_hash: str = field(repr=False)
    papel: Papel
    ativa: bool = True

    @classmethod
    def nova(cls, email: EmailConta, senha_hash: str, papel: Papel) -> ContaAdmin:
        return cls(id=uuid4(), email=email, senha_hash=senha_hash, papel=papel, ativa=True)

    def autenticado(self) -> AdminAutenticado:
        return AdminAutenticado(conta_id=self.id, papel=self.papel)
