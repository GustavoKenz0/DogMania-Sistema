"""Categoria e Subcategoria — RN-09 a RN-12."""

from __future__ import annotations

from dataclasses import dataclass, field
from uuid import UUID, uuid4

from dogmania.domain.erros import RegraVioladaError
from dogmania.domain.valores import NomeCategoria, NomeSubcategoria


@dataclass(slots=True)
class Subcategoria:
    """Detalha a categoria. ``associada_a_id`` liga uma seção geral (ex.: Rações › Ração para
    cães) à subcategoria do animal (Cães › Ração): é a associação explícita da RN-12."""

    id: UUID
    categoria_id: UUID
    nome: NomeSubcategoria
    ordem: int
    associada_a_id: UUID | None = None

    def renomear(self, nome: NomeSubcategoria) -> None:
        self.nome = nome


@dataclass(slots=True)
class Categoria:
    id: UUID
    nome: NomeCategoria
    ordem: int
    subcategorias: list[Subcategoria] = field(default_factory=list)

    @classmethod
    def nova(cls, nome: NomeCategoria, ordem: int, id: UUID | None = None) -> Categoria:
        return cls(id=id or uuid4(), nome=nome, ordem=ordem)

    def renomear(self, nome: NomeCategoria) -> None:
        """RN-10: renomear não mexe nos produtos, que apontam para o id."""
        self.nome = nome

    def adicionar_subcategoria(
        self,
        nome: NomeSubcategoria,
        associada_a: Subcategoria | None = None,
        id: UUID | None = None,
    ) -> Subcategoria:
        if any(s.nome.chave == nome.chave for s in self.subcategorias):
            raise RegraVioladaError(
                "subcategoria_duplicada",
                "Já existe uma subcategoria com esse nome nesta categoria.",
            )
        if associada_a is not None and associada_a.categoria_id == self.id:
            raise RegraVioladaError(
                "associacao_invalida",
                "A associação liga uma seção geral a uma subcategoria de outra categoria.",
            )
        subcategoria = Subcategoria(
            id=id or uuid4(),
            categoria_id=self.id,
            nome=nome,
            ordem=len(self.subcategorias) + 1,
            associada_a_id=associada_a.id if associada_a else None,
        )
        self.subcategorias.append(subcategoria)
        return subcategoria

    def possui_subcategoria(self, subcategoria_id: UUID) -> bool:
        return any(s.id == subcategoria_id for s in self.subcategorias)

    def subcategoria(self, subcategoria_id: UUID) -> Subcategoria | None:
        return next((s for s in self.subcategorias if s.id == subcategoria_id), None)
