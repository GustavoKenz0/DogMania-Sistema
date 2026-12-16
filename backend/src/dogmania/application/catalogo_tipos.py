"""Tipos do catálogo público compartilhados pelas portas de entrada e de saída (ADR-004)."""

from __future__ import annotations

from enum import StrEnum


class OrdemCatalogo(StrEnum):
    """RN-48: mais recentes por padrão; menor preço, maior preço ou nome (A–Z)."""

    RECENTES = "recentes"
    MENOR_PRECO = "menor_preco"
    MAIOR_PRECO = "maior_preco"
    NOME = "nome"
