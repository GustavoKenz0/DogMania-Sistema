from __future__ import annotations

from dataclasses import dataclass
from math import ceil

TAMANHO_PAGINA_PADRAO = 24
TAMANHO_PAGINA_MAXIMO = 60
TAMANHO_PAGINA_CATALOGO = 12  # RN-48: catálogo público com 12 por página


@dataclass(frozen=True, slots=True)
class PedidoPagina:
    pagina: int = 1
    tamanho: int = TAMANHO_PAGINA_PADRAO

    def __post_init__(self) -> None:
        if self.pagina < 1:
            raise ValueError("pagina começa em 1")
        if not 1 <= self.tamanho <= TAMANHO_PAGINA_MAXIMO:
            raise ValueError(f"tamanho entre 1 e {TAMANHO_PAGINA_MAXIMO}")

    @property
    def deslocamento(self) -> int:
        return (self.pagina - 1) * self.tamanho


@dataclass(frozen=True, slots=True)
class Pagina[T]:
    itens: list[T]
    total: int
    pedido: PedidoPagina

    @property
    def total_paginas(self) -> int:
        return ceil(self.total / self.pedido.tamanho) if self.total else 0
