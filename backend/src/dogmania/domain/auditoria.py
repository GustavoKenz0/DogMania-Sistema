"""Registro de auditoria — RN-38. Imutável; expira em 14 dias."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from enum import StrEnum
from typing import Any
from uuid import UUID, uuid4

from dogmania.domain.conta import AdminAutenticado, Papel

RETENCAO_AUDITORIA = timedelta(days=14)


class AcaoAuditoria(StrEnum):
    CRIACAO = "criacao"
    EDICAO = "edicao"
    DISPONIBILIDADE = "disponibilidade"
    EXCLUSAO = "exclusao"


class TipoItemAuditoria(StrEnum):
    PRODUTO = "produto"
    CATEGORIA = "categoria"
    SUBCATEGORIA = "subcategoria"


@dataclass(frozen=True, slots=True)
class RegistroAuditoria:
    ocorrido_em: datetime
    conta_id: UUID
    conta_papel: Papel
    acao: AcaoAuditoria
    tipo_item: TipoItemAuditoria
    item_id: UUID
    item_nome: str
    antes: dict[str, Any] | None
    depois: dict[str, Any] | None
    id: UUID = field(default_factory=uuid4)

    @classmethod
    def de(
        cls,
        admin: AdminAutenticado,
        acao: AcaoAuditoria,
        tipo_item: TipoItemAuditoria,
        item_id: UUID,
        item_nome: str,
        agora: datetime,
        antes: dict[str, Any] | None = None,
        depois: dict[str, Any] | None = None,
    ) -> RegistroAuditoria:
        return cls(
            ocorrido_em=agora,
            conta_id=admin.conta_id,
            conta_papel=admin.papel,
            acao=acao,
            tipo_item=tipo_item,
            item_id=item_id,
            item_nome=item_nome,
            antes=antes,
            depois=depois,
        )

    def expirado(self, agora: datetime) -> bool:
        return agora - self.ocorrido_em > RETENCAO_AUDITORIA
