"""Repositórios de escrita usados pelos casos de uso dentro de uma UnitOfWork."""

from __future__ import annotations

from abc import ABC, abstractmethod
from uuid import UUID

from dogmania.domain.auditoria import RegistroAuditoria
from dogmania.domain.categoria import Categoria
from dogmania.domain.produto import Produto
from dogmania.domain.valores import NomeCategoria


class CategoriaRepositoryPort(ABC):
    """Categorias com suas subcategorias (agregado). Ordenadas por ``ordem``."""

    @abstractmethod
    def listar(self) -> list[Categoria]: ...

    @abstractmethod
    def obter(self, categoria_id: UUID) -> Categoria | None: ...

    @abstractmethod
    def obter_por_nome(self, nome: NomeCategoria) -> Categoria | None:
        """Busca sem diferenciar maiúsculas e minúsculas (RN-10)."""

    @abstractmethod
    def adicionar(self, categoria: Categoria) -> None: ...

    @abstractmethod
    def salvar(self, categoria: Categoria) -> None:
        """Grava nome, ordem e subcategorias (inclusive as removidas da lista)."""

    @abstractmethod
    def remover(self, categoria_id: UUID) -> None: ...


class ProdutoRepositoryPort(ABC):
    @abstractmethod
    def obter(self, produto_id: UUID) -> Produto | None: ...

    @abstractmethod
    def obter_por_chave_idempotencia(self, chave: UUID) -> Produto | None:
        """RNF-21: o mesmo envio do formulário não cria dois produtos."""

    @abstractmethod
    def adicionar(self, produto: Produto, chave_idempotencia: UUID | None = None) -> None: ...

    @abstractmethod
    def salvar(self, produto: Produto) -> None: ...

    @abstractmethod
    def remover(self, produto_id: UUID) -> None:
        """RN-17: exclusão definitiva."""

    @abstractmethod
    def contar_por_categoria(self, categoria_id: UUID) -> int:
        """RN-10: uma categoria só é excluída sem produtos vinculados."""

    @abstractmethod
    def contar_por_subcategoria(self, subcategoria_id: UUID) -> int: ...


class AuditoriaPort(ABC):
    """Escrita da auditoria; sempre na mesma transação da mudança (RN-38, RNF-20)."""

    @abstractmethod
    def registrar(self, registro: RegistroAuditoria) -> None: ...
