"""Portas de entrada das categorias e subcategorias (F03 · Lote 1C · RN-09 a RN-12, ADR-005)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Sequence
from dataclasses import dataclass
from uuid import UUID

from dogmania.domain.conta import AdminAutenticado


@dataclass(frozen=True, slots=True)
class SubcategoriaVista:
    """Subcategoria como as telas a veem. ``ligadas_ids`` já é simétrico e sem ids órfãos."""

    id: UUID
    nome: str
    ligadas_ids: tuple[UUID, ...]
    quantidade_produtos: int = 0


@dataclass(frozen=True, slots=True)
class CategoriaVista:
    id: UUID
    nome: str
    ordem: int
    subcategorias: tuple[SubcategoriaVista, ...]
    quantidade_produtos: int = 0


class ListarCategoriasPort(ABC):
    """Taxonomia pública, na ordem do menu (RN-24, RN-25). Sem contagens."""

    @abstractmethod
    def executar(self) -> list[CategoriaVista]: ...


class GerirCategoriasPort(ABC):
    """CRUD administrativo (RN-10). Toda escrita grava auditoria na mesma transação (RN-38),
    com a conta de ``admin``; em edição simultânea vale a última gravação (RN-45).

    Erros: ``ValorInvalido`` (422), ``RegraVioladaError`` (409), ``ItemNaoEncontrado`` (404),
    ``ServicoIndisponivel`` (503)."""

    @abstractmethod
    def listar(self) -> list[CategoriaVista]:
        """Com a quantidade de produtos de cada categoria e subcategoria."""

    @abstractmethod
    def criar_categoria(self, admin: AdminAutenticado, nome: str) -> CategoriaVista: ...

    @abstractmethod
    def renomear_categoria(
        self, admin: AdminAutenticado, categoria_id: UUID, nome: str
    ) -> CategoriaVista: ...

    @abstractmethod
    def excluir_categoria(self, admin: AdminAutenticado, categoria_id: UUID) -> None:
        """Só sem produtos vinculados; senão 409 informando quantos."""

    @abstractmethod
    def criar_subcategoria(
        self,
        admin: AdminAutenticado,
        categoria_id: UUID,
        nome: str,
        ligadas_ids: Sequence[UUID],
    ) -> SubcategoriaVista: ...

    @abstractmethod
    def editar_subcategoria(
        self,
        admin: AdminAutenticado,
        categoria_id: UUID,
        subcategoria_id: UUID,
        nome: str,
        ligadas_ids: Sequence[UUID],
    ) -> SubcategoriaVista:
        """``ligadas_ids`` é o conjunto completo: substitui as ligações atuais."""

    @abstractmethod
    def excluir_subcategoria(
        self, admin: AdminAutenticado, categoria_id: UUID, subcategoria_id: UUID
    ) -> None:
        """Só depois de mover os produtos (409 informando quantos); desfaz as ligações."""
