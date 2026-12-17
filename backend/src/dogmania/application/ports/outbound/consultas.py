"""Portas só de leitura, separadas por quem as consome (ISP)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

from dogmania.application.catalogo_tipos import OrdemCatalogo
from dogmania.application.ports.outbound.paginacao import (
    TAMANHO_PAGINA_CATALOGO,
    Pagina,
    PedidoPagina,
)
from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from dogmania.domain.produto import Produto
from dogmania.domain.valores import Disponibilidade


def _pagina_do_catalogo() -> PedidoPagina:
    return PedidoPagina(tamanho=TAMANHO_PAGINA_CATALOGO)


@dataclass(frozen=True, slots=True)
class FiltroCatalogo:
    """RN-23 a RN-26 e RN-48 (ADR-004, 2.2).

    As ligações da RN-12 já chegam resolvidas pelo caso de uso (``domain.classificacao``), em
    conjuntos de ids; o adaptador só filtra com ``IN`` e não conhece o modelo das ligações.

    - ``termo``: parte do nome ou da descrição, sem caixa e sem acento. Vazio = sem busca.
    - ``categoria_id`` + ``subcategorias_da_categoria``: produto da categoria **ou** de uma
      subcategoria (de outra categoria) ligada a ela.
    - ``subcategorias``: ``None`` = sem filtro; conjunto = só produtos dessas subcategorias
      (a escolhida e as equivalentes). Conjunto vazio = nenhum produto (id inexistente).
    - ``promocao``: só produtos com selo de promoção (RN-13a, ADR-007).
    """

    termo: str | None = None
    categoria_id: UUID | None = None
    subcategorias_da_categoria: frozenset[UUID] = frozenset()
    subcategorias: frozenset[UUID] | None = None
    promocao: bool = False
    ordem: OrdemCatalogo = OrdemCatalogo.RECENTES
    pagina: PedidoPagina = field(default_factory=_pagina_do_catalogo)


class CatalogoPublicoPort(ABC):
    """Consultas do site público. **Nunca** devolvem produto Sem estoque (RN-19, RN-22)."""

    @abstractmethod
    def buscar(self, filtro: FiltroCatalogo) -> Pagina[Produto]:
        """Ordem estável (desempate por id), para a paginação não repetir nem pular itens."""

    @abstractmethod
    def obter_a_venda(self, produto_id: UUID) -> Produto | None: ...

    @abstractmethod
    def relacionados(self, produto: Produto, limite: int = 4) -> list[Produto]:
        """RN-29: só da mesma categoria principal, sem o próprio, sem completar com outras."""

    @abstractmethod
    def destaques(self, limite: int = 4) -> list[Produto]:
        """RN-30: os À venda cadastrados mais recentemente, do mais novo ao mais antigo."""


@dataclass(frozen=True, slots=True)
class FiltroProdutosAdmin:
    """RN-36: nome ou categoria; Todos (None) / À venda / Sem estoque; aba Em promoção (RN-13a)."""

    termo: str | None = None
    disponibilidade: Disponibilidade | None = None
    promocao: bool = False
    pagina: PedidoPagina = field(default_factory=PedidoPagina)


@dataclass(frozen=True, slots=True)
class ContagemProdutos:
    todos: int
    a_venda: int
    sem_estoque: int
    promocao: int = 0


@dataclass(frozen=True, slots=True)
class ResultadoProdutosAdmin:
    pagina: Pagina[Produto]
    contagem: ContagemProdutos


class ConsultaProdutosAdminPort(ABC):
    @abstractmethod
    def listar(self, filtro: FiltroProdutosAdmin) -> ResultadoProdutosAdmin: ...


@dataclass(frozen=True, slots=True)
class FiltroAuditoria:
    """RN-38: filtro por período, tipo de ação e produto ou categoria."""

    inicio: datetime | None = None
    fim: datetime | None = None
    acao: AcaoAuditoria | None = None
    tipo_item: TipoItemAuditoria | None = None
    item_id: UUID | None = None
    pagina: PedidoPagina = field(default_factory=PedidoPagina)


class ConsultaAuditoriaPort(ABC):
    @abstractmethod
    def consultar(self, filtro: FiltroAuditoria) -> Pagina[RegistroAuditoria]:
        """Do mais recente para o mais antigo."""

    @abstractmethod
    def expurgar_anteriores_a(self, limite: datetime) -> int:
        """Apaga registros mais antigos que ``limite`` (14 dias, RN-38). Devolve quantos."""
