"""Fábricas de objetos de domínio para os testes."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from dogmania.domain.categoria import Categoria
from dogmania.domain.conta import AdminAutenticado, ContaAdmin, EmailConta, Papel
from dogmania.domain.produto import DadosProduto, Produto
from dogmania.domain.valores import (
    Descricao,
    Disponibilidade,
    ImagemProduto,
    NomeProduto,
    Preco,
)

AGORA = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)
ADMIN = AdminAutenticado(conta_id=UUID("00000000-0000-4000-8000-000000000001"), papel=Papel.ADMIN)
# Senha das contas de teste; o HasherSenhaFalso grava "falso$<senha>".
SENHA = "senha-correta-123"


def produto(
    categoria: Categoria,
    nome: str = "Ração Golden",
    agora: datetime = AGORA,
    disponibilidade: Disponibilidade = Disponibilidade.A_VENDA,
    subcategoria_id: UUID | None = None,
    descricao: str = "Descrição do produto.",
) -> Produto:
    return Produto.novo(
        DadosProduto(
            nome=NomeProduto(nome),
            descricao=Descricao(descricao),
            preco=Preco("10.00"),
            categoria=categoria,
            subcategoria_id=subcategoria_id,
            selo=None,
            imagem=ImagemProduto.por_url("https://exemplo.com/p.webp"),
        ),
        agora=agora,
        disponibilidade=disponibilidade,
    )


def conta_admin(
    email: str = "loja@dogmania.com.br",
    papel: Papel = Papel.ADMIN,
    ativa: bool = True,
    senha_hash: str = f"falso${SENHA}",
) -> ContaAdmin:
    """Conta com o mesmo id de ``ADMIN`` (sessões de teste valem para ela)."""
    return ContaAdmin(
        id=ADMIN.conta_id, email=EmailConta(email), senha_hash=senha_hash, papel=papel, ativa=ativa
    )
