"""Repositórios de escrita usados pelos casos de uso dentro de uma UnitOfWork."""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Mapping
from dataclasses import dataclass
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
        """Grava nome e ordem da categoria, cria ou atualiza as subcategorias do objeto e
        aplica só as diferenças das ligações delas (ADR-005). **Não** apaga subcategoria
        ausente do objeto: para isso existe ``remover_subcategoria``."""

    @abstractmethod
    def remover_subcategoria(self, subcategoria_id: UUID) -> None:
        """Exclusão explícita; as ligações dela são desfeitas junto (RN-12)."""

    @abstractmethod
    def remover(self, categoria_id: UUID) -> None: ...

    @abstractmethod
    def bloquear_para_escrita(self) -> None:
        """Serializa as escritas da taxonomia até o fim da transação (ADR-005 2.7). Chamar
        antes de ler o que vai ser alterado."""


@dataclass(frozen=True)
class ContagemProdutos:
    """Produtos vinculados a cada categoria e subcategoria. Quem não tem produto não aparece."""

    por_categoria: Mapping[UUID, int]
    por_subcategoria: Mapping[UUID, int]

    def da_categoria(self, categoria_id: UUID) -> int:
        return self.por_categoria.get(categoria_id, 0)

    def da_subcategoria(self, subcategoria_id: UUID) -> int:
        return self.por_subcategoria.get(subcategoria_id, 0)


class ProdutoRepositoryPort(ABC):
    @abstractmethod
    def obter(self, produto_id: UUID) -> Produto | None: ...

    @abstractmethod
    def obter_para_edicao(self, produto_id: UUID) -> Produto | None:
        """Lê e trava o produto até o fim da transação (RN-45, ADR-008 2.4)."""

    @abstractmethod
    def obter_por_chave_idempotencia(self, chave: UUID) -> Produto | None:
        """RNF-21: o mesmo envio do formulário não cria dois produtos."""

    @abstractmethod
    def adicionar(self, produto: Produto, chave_idempotencia: UUID | None = None) -> bool:
        """``False`` se a chave já criou um produto: nada foi gravado (RNF-21, ADR-008 2.3)."""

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

    @abstractmethod
    def contar_por_classificacao(self) -> ContagemProdutos:
        """Todas as contagens numa leitura só, para listas (ADR-011)."""


class AuditoriaPort(ABC):
    """Escrita da auditoria; sempre na mesma transação da mudança (RN-38, RNF-20)."""

    @abstractmethod
    def registrar(self, registro: RegistroAuditoria) -> None: ...
