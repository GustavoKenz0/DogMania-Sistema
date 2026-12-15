"""Conta administrativa — RN-02, RN-03. Detalhes de senha e sessão ficam no Lote 1A (F07)."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID


class Papel(StrEnum):
    """RN-03: os dois papéis têm exatamente as mesmas permissões; só a conta muda."""

    ADMIN = "ADMIN"
    SUPER_ADMIN = "SUPER_ADMIN"


@dataclass(frozen=True, slots=True)
class AdminAutenticado:
    """Quem está fazendo a requisição administrativa, já conferido no servidor (RN-39)."""

    conta_id: UUID
    papel: Papel
