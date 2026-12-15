"""Portas só de leitura, separadas por quem as consome (ISP)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

from dogmania.application.ports.outbound.paginacao import Pagina, PedidoPagina
from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from dogmania.domain.produto import Produto
from dogmania.domain.valores import Disponibilidade


@dataclass(frozen=True, slots=True)
class FiltroCatalogo:
    """RN-23 a RN-26: termo (nome ou descrição, sem caixa e sem acento) + categoria + sub."""

    termo: str | None = None
    categoria_id: UUID | None = None
    subcategoria_id: UUID | None = None
    pagina: PedidoPagina = field(default_factory=PedidoPagina)


class CatalogoPublicoPort(ABC):
    """Consultas do site público. **Nunca** devolvem produto Sem estoque (RN-19, RN-22)."""

    @abstractmethod
    def buscar(self, filtro: FiltroCatalogo) -> Pagina[Produto]:
        """Subcategoria inclui as associações compartilhadas da RN-12 (RN-25)."""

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
    """RN-36: nome ou categoria; Todos (None) / À venda / Sem estoque."""

    termo: str | None = None
    disponibilidade: Disponibilidade | None = None
    pagina: PedidoPagina = field(default_factory=PedidoPagina)


@dataclass(frozen=True, slots=True)
class ContagemProdutos:
    todos: int
    a_venda: int
    sem_estoque: int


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
