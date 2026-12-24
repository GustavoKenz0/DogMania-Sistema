"""Entidade Produto — RN-04 a RN-21."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from dogmania.domain.categoria import Categoria
from dogmania.domain.erros import ValorInvalido
from dogmania.domain.valores import (
    Descricao,
    Disponibilidade,
    ImagemProduto,
    NomeProduto,
    Preco,
    Selo,
)

FOTOS_MAX = 6  # RN-14: a principal e mais cinco (ADR-013)
FOTOS_EXTRAS_MAX = FOTOS_MAX - 1


def validar_fotos(principal: ImagemProduto, extras: tuple[ImagemProduto, ...]) -> None:
    """RN-14: até 6 fotos, sem repetir."""
    if len(extras) > FOTOS_EXTRAS_MAX:
        raise ValorInvalido("imagens_extras", f"o produto pode ter no máximo {FOTOS_MAX} fotos.")
    if len({principal, *extras}) != len(extras) + 1:
        raise ValorInvalido("imagens_extras", "a mesma foto aparece mais de uma vez.")


@dataclass(frozen=True, slots=True)
class DadosProduto:
    """Campos editáveis de um produto, já validados pelos Value Objects (RN-05)."""

    nome: NomeProduto
    descricao: Descricao
    preco: Preco
    categoria: Categoria
    subcategoria_id: UUID | None
    selo: Selo | None
    imagem: ImagemProduto
    imagens_extras: tuple[ImagemProduto, ...] = ()

    def __post_init__(self) -> None:
        validar_fotos(self.imagem, self.imagens_extras)

    def validar_classificacao(self) -> None:
        """RN-11: subcategoria nova precisa ser uma opção da categoria escolhida."""
        self.categoria.exigir_opcao(self.subcategoria_id)


@dataclass(slots=True)
class Produto:
    id: UUID
    nome: NomeProduto
    descricao: Descricao
    preco: Preco
    categoria_id: UUID
    subcategoria_id: UUID | None
    selo: Selo | None
    imagem: ImagemProduto
    disponibilidade: Disponibilidade
    criado_em: datetime
    atualizado_em: datetime
    # RN-11: subcategoria histórica (importada) que não existe mais nas opções atuais.
    subcategoria_legada: str | None = None
    # RN-14: as fotos além da principal, na ordem de exibição (ADR-013).
    imagens_extras: tuple[ImagemProduto, ...] = ()

    @classmethod
    def novo(
        cls,
        dados: DadosProduto,
        agora: datetime,
        disponibilidade: Disponibilidade = Disponibilidade.A_VENDA,  # RN-15
        id: UUID | None = None,
    ) -> Produto:
        dados.validar_classificacao()
        return cls(
            id=id or uuid4(),
            nome=dados.nome,
            descricao=dados.descricao,
            preco=dados.preco,
            categoria_id=dados.categoria.id,
            subcategoria_id=dados.subcategoria_id,
            selo=dados.selo,
            imagem=dados.imagem,
            disponibilidade=disponibilidade,
            criado_em=agora,
            atualizado_em=agora,
            imagens_extras=dados.imagens_extras,
        )

    @property
    def esta_a_venda(self) -> bool:
        return self.disponibilidade is Disponibilidade.A_VENDA

    def editar(
        self, dados: DadosProduto, disponibilidade: Disponibilidade, agora: datetime
    ) -> None:
        """Substitui os dados (RF-ADM-07). RN-11: a subcategoria antiga fica até o admin escolher
        outra ou trocar a categoria."""
        dados.validar_classificacao()
        if dados.subcategoria_id is not None or dados.categoria.id != self.categoria_id:
            self.subcategoria_legada = None
        self.nome = dados.nome
        self.descricao = dados.descricao
        self.preco = dados.preco
        self.categoria_id = dados.categoria.id
        self.subcategoria_id = dados.subcategoria_id
        self.selo = dados.selo
        self.imagem = dados.imagem
        self.imagens_extras = dados.imagens_extras
        self.disponibilidade = disponibilidade
        self.atualizado_em = agora

    def alterar_disponibilidade(self, disponibilidade: Disponibilidade, agora: datetime) -> None:
        """RN-19/RN-20: Sem estoque esconde do público sem apagar; À venda reexibe."""
        self.disponibilidade = disponibilidade
        self.atualizado_em = agora

    def instantaneo(self) -> dict[str, Any]:
        """Valores "antes/depois" para a auditoria (RN-38). Só dados do catálogo."""
        return {
            "nome": self.nome.valor,
            "descricao": self.descricao.valor,
            "preco": str(self.preco),
            "categoria_id": str(self.categoria_id),
            "subcategoria_id": str(self.subcategoria_id) if self.subcategoria_id else None,
            "subcategoria_legada": self.subcategoria_legada,
            "selo": self.selo.valor if self.selo else None,
            "imagem_url": self.imagem.url,
            "imagem_chave": self.imagem.chave,
            "fotos_extras": [i.url or i.chave for i in self.imagens_extras],
            "disponibilidade": self.disponibilidade.value,
        }
