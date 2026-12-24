"""Casos de uso do catálogo público (F04, F05; destaques da F01). Lote 1B, ADR-004."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from uuid import UUID

from dogmania.application.catalogo_tipos import OrdemCatalogo
from dogmania.application.ports.outbound.paginacao import TAMANHO_PAGINA_CATALOGO


@dataclass(frozen=True, slots=True)
class Referencia:
    """Categoria ou subcategoria como o visitante a vê: id e nome atual."""

    id: UUID
    nome: str


@dataclass(frozen=True, slots=True)
class ProdutoPublico:
    """Produto À venda pronto para a tela. Não leva disponibilidade nem dados do painel."""

    id: UUID
    nome: str
    descricao: str
    preco: str
    categoria: Referencia
    subcategoria: Referencia | None
    selo: str | None
    imagem_url: str
    # Endereços das outras fotos, para a página do produto (ADR-013).
    fotos_extras: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class ConsultaCatalogo:
    """Pedido do visitante (RN-23 a RN-26, RN-48). Ids inexistentes não classificam nada."""

    termo: str | None = None
    categoria_id: UUID | None = None
    subcategoria_id: UUID | None = None
    promocao: bool = False
    ordem: OrdemCatalogo = OrdemCatalogo.RECENTES
    pagina: int = 1
    tamanho: int = TAMANHO_PAGINA_CATALOGO


@dataclass(frozen=True, slots=True)
class PaginaCatalogo:
    itens: list[ProdutoPublico]
    total: int
    pagina: int
    tamanho: int
    total_paginas: int


class BuscarCatalogoPort(ABC):
    @abstractmethod
    def executar(self, consulta: ConsultaCatalogo) -> PaginaCatalogo: ...


class ObterProdutoPublicoPort(ABC):
    @abstractmethod
    def executar(self, produto_id: UUID) -> ProdutoPublico:
        """``ItemNaoEncontrado`` para inexistente, excluído ou Sem estoque (RN-19, RN-28)."""


class ListarRelacionadosPort(ABC):
    @abstractmethod
    def executar(self, produto_id: UUID) -> list[ProdutoPublico]:
        """Até 4 da mesma categoria (RN-29). Produto fora do catálogo → ``ItemNaoEncontrado``."""


class ListarDestaquesPort(ABC):
    @abstractmethod
    def executar(self) -> list[ProdutoPublico]:
        """Até 4 À venda, mais recentes primeiro (RN-30)."""
