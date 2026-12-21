"""Categoria e Subcategoria — RN-09 a RN-12 (ligações: ADR-005)."""

from __future__ import annotations

from dataclasses import dataclass, field
from uuid import UUID, uuid4

from dogmania.domain.erros import ItemNaoEncontrado, RegraVioladaError, ValorInvalido
from dogmania.domain.valores import NomeCategoria, NomeSubcategoria

LIGACOES_MAX = 50  # ADR-005 2.1: limite por subcategoria, contra abuso


@dataclass(slots=True)
class Subcategoria:
    """Detalha a categoria. ``ligadas_ids`` guarda as ligações da RN-12 (ADR-005): o produto
    cadastrado aqui também aparece nas ligadas, e vice-versa. A ligação é simétrica; quem a cria
    deve usar :func:`ligar`, que grava as duas pontas."""

    id: UUID
    categoria_id: UUID
    nome: NomeSubcategoria
    ordem: int
    ligadas_ids: set[UUID] = field(default_factory=set)

    def renomear(self, nome: NomeSubcategoria) -> None:
        self.nome = nome


def _exigir_vaga(sub: Subcategoria, outra: Subcategoria) -> None:
    if outra.id not in sub.ligadas_ids and len(sub.ligadas_ids) >= LIGACOES_MAX:
        raise ValorInvalido(
            "ligadas_ids",
            f'"{sub.nome.valor}" já tem {LIGACOES_MAX} ligações; desfaça alguma antes.',
        )


def ligar(a: Subcategoria, b: Subcategoria) -> None:
    """Liga duas subcategorias nos dois sentidos (RN-12). Só a autoligação é proibida; cada
    ponta tem no máximo ``LIGACOES_MAX`` ligações, contadas sem repetidos (ADR-005)."""
    if a.id == b.id:
        raise ValorInvalido("ligadas_ids", "uma subcategoria não pode ser ligada a ela mesma.")
    _exigir_vaga(a, b)
    _exigir_vaga(b, a)
    a.ligadas_ids.add(b.id)
    b.ligadas_ids.add(a.id)


def desligar(a: Subcategoria, b: Subcategoria) -> None:
    """Desfaz a ligação nos dois sentidos; os produtos não mudam (RN-12)."""
    a.ligadas_ids.discard(b.id)
    b.ligadas_ids.discard(a.id)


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

    def _exigir_nome_livre(self, nome: NomeSubcategoria, exceto: UUID | None = None) -> None:
        if any(s.nome.chave == nome.chave and s.id != exceto for s in self.subcategorias):
            raise RegraVioladaError(
                "subcategoria_duplicada",
                "Já existe uma subcategoria com esse nome nesta categoria.",
            )

    def adicionar_subcategoria(
        self, nome: NomeSubcategoria, id: UUID | None = None
    ) -> Subcategoria:
        self._exigir_nome_livre(nome)
        ordem = max((s.ordem for s in self.subcategorias), default=0) + 1
        subcategoria = Subcategoria(id=id or uuid4(), categoria_id=self.id, nome=nome, ordem=ordem)
        self.subcategorias.append(subcategoria)
        return subcategoria

    def renomear_subcategoria(self, subcategoria_id: UUID, nome: NomeSubcategoria) -> Subcategoria:
        """RN-10: nome único na categoria; os produtos apontam para o id e seguem o novo nome."""
        subcategoria = self.subcategoria(subcategoria_id)
        if subcategoria is None:
            raise ItemNaoEncontrado("subcategoria")
        self._exigir_nome_livre(nome, exceto=subcategoria_id)
        subcategoria.renomear(nome)
        return subcategoria

    def remover_subcategoria(self, subcategoria_id: UUID) -> Subcategoria:
        subcategoria = self.subcategoria(subcategoria_id)
        if subcategoria is None:
            raise ItemNaoEncontrado("subcategoria")
        self.subcategorias.remove(subcategoria)
        return subcategoria

    def exigir_opcao(self, subcategoria_id: UUID | None) -> None:
        """RN-11: subcategoria escolhida precisa ser uma opção desta categoria."""
        if subcategoria_id is not None and not self.possui_subcategoria(subcategoria_id):
            raise ValorInvalido("subcategoria_id", "não pertence à categoria escolhida.")

    def possui_subcategoria(self, subcategoria_id: UUID) -> bool:
        return any(s.id == subcategoria_id for s in self.subcategorias)

    def subcategoria(self, subcategoria_id: UUID) -> Subcategoria | None:
        return next((s for s in self.subcategorias if s.id == subcategoria_id), None)
