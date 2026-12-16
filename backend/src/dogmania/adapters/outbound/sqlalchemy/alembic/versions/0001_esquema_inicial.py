"""Esquema inicial e semente da taxonomia (Lote 0).

Migração autocontida: as tabelas estão escritas aqui como eram em 15/12/2026, para que
mudanças futuras em ``tabelas.py`` entrem como novas migrações sem alterar esta.

Revision ID: 0001
Revises:
Create Date: 2026-12-15
"""

from typing import Any
from uuid import UUID, uuid5

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

_FUNCAO_NORMALIZAR = """
CREATE FUNCTION dogmania_normalizar(texto text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, texto)) $$
"""


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute(_FUNCAO_NORMALIZAR)
    op.create_table(
        "categorias",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("nome", sa.String(length=80), nullable=False),
        sa.Column("ordem", sa.Integer(), nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint("lower(nome) <> 'todos'", name=op.f("ck_categorias_nome_nao_todos")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_categorias")),
    )
    op.create_index(
        "uq_categorias_nome_sem_caixa",
        "categorias",
        [sa.literal_column("lower(nome)")],
        unique=True,
    )
    op.create_table(
        "contas_admin",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("senha_hash", sa.String(length=255), nullable=False),
        sa.Column("papel", sa.String(length=20), nullable=False),
        sa.Column("ativa", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "criado_em", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.CheckConstraint(
            "papel in ('ADMIN', 'SUPER_ADMIN')", name=op.f("ck_contas_admin_papel_valido")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contas_admin")),
    )
    op.create_index(
        "uq_contas_admin_email_sem_caixa",
        "contas_admin",
        [sa.literal_column("lower(email)")],
        unique=True,
    )
    op.create_table(
        "registros_auditoria",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("ocorrido_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("conta_id", sa.Uuid(), nullable=False),
        sa.Column("conta_papel", sa.String(length=20), nullable=False),
        sa.Column("acao", sa.String(length=20), nullable=False),
        sa.Column("tipo_item", sa.String(length=20), nullable=False),
        sa.Column("item_id", sa.Uuid(), nullable=False),
        sa.Column("item_nome", sa.String(length=150), nullable=False),
        sa.Column("antes", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("depois", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_registros_auditoria")),
    )
    op.create_index(
        "ix_registros_auditoria_item_id", "registros_auditoria", ["item_id"], unique=False
    )
    op.create_index(
        "ix_registros_auditoria_ocorrido_em", "registros_auditoria", ["ocorrido_em"], unique=False
    )
    op.create_table(
        "sessoes_admin",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("conta_id", sa.Uuid(), nullable=False),
        sa.Column("criada_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expira_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ultimo_uso_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("encerrada_em", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["conta_id"],
            ["contas_admin.id"],
            name=op.f("fk_sessoes_admin_conta_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sessoes_admin")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_sessoes_admin_token_hash")),
    )
    op.create_index("ix_sessoes_admin_conta_id", "sessoes_admin", ["conta_id"], unique=False)
    op.create_table(
        "subcategorias",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("categoria_id", sa.Uuid(), nullable=False),
        sa.Column("nome", sa.String(length=80), nullable=False),
        sa.Column("ordem", sa.Integer(), nullable=False),
        sa.Column("associada_a_id", sa.Uuid(), nullable=True),
        sa.ForeignKeyConstraint(
            ["associada_a_id"],
            ["subcategorias.id"],
            name=op.f("fk_subcategorias_associada_a_id"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["categoria_id"],
            ["categorias.id"],
            name=op.f("fk_subcategorias_categoria_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_subcategorias")),
    )
    op.create_index(
        "uq_subcategorias_nome_por_categoria",
        "subcategorias",
        ["categoria_id", sa.literal_column("lower(nome)")],
        unique=True,
    )
    op.create_table(
        "produtos",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("nome", sa.String(length=150), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=False),
        sa.Column("preco", sa.Numeric(precision=9, scale=2), nullable=False),
        sa.Column("categoria_id", sa.Uuid(), nullable=False),
        sa.Column("subcategoria_id", sa.Uuid(), nullable=True),
        sa.Column("subcategoria_legada", sa.String(length=80), nullable=True),
        sa.Column("selo", sa.String(length=30), nullable=True),
        sa.Column("imagem_url", sa.String(length=2048), nullable=True),
        sa.Column("imagem_chave", sa.String(length=255), nullable=True),
        sa.Column("disponibilidade", sa.String(length=20), nullable=False),
        sa.Column("chave_idempotencia", sa.Uuid(), nullable=True),
        sa.Column("criado_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("atualizado_em", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "disponibilidade in ('a_venda', 'sem_estoque')",
            name=op.f("ck_produtos_disponibilidade_valida"),
        ),
        sa.CheckConstraint(
            "(imagem_url is null) <> (imagem_chave is null)", name=op.f("ck_produtos_uma_imagem")
        ),
        sa.CheckConstraint(
            "char_length(descricao) <= 5000", name=op.f("ck_produtos_descricao_tamanho")
        ),
        sa.CheckConstraint("preco > 0 and preco <= 500000", name=op.f("ck_produtos_preco_faixa")),
        sa.ForeignKeyConstraint(
            ["categoria_id"],
            ["categorias.id"],
            name=op.f("fk_produtos_categoria_id"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["subcategoria_id"],
            ["subcategorias.id"],
            name=op.f("fk_produtos_subcategoria_id"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_produtos")),
        sa.UniqueConstraint("chave_idempotencia", name=op.f("uq_produtos_chave_idempotencia")),
    )
    op.create_index("ix_produtos_categoria_id", "produtos", ["categoria_id"], unique=False)
    op.create_index("ix_produtos_subcategoria_id", "produtos", ["subcategoria_id"], unique=False)
    op.create_index(
        "ix_produtos_vitrine",
        "produtos",
        ["disponibilidade", sa.literal_column("criado_em DESC")],
        unique=False,
    )
    # RN-23: busca sem caixa e sem acento no nome ou na descrição (o Lote 1B usa este índice).
    op.execute(
        "CREATE INDEX ix_produtos_busca_trgm ON produtos USING gin "
        "(dogmania_normalizar(nome || ' ' || descricao) gin_trgm_ops)"
    )
    _semear_taxonomia()


# Semente congelada em 15/12/2026 (seção 8 das regras e ADR-002 2.6). Cópia autocontida:
# a migração não importa o domínio, para que mudanças futuras nele não alterem o que esta
# migração grava. ``tests/unit/test_migracao_0001_congelada.py`` confere que o resultado é
# idêntico ao de ``taxonomia_inicial``. Formato: categoria → [(subcategoria, ligada_a)].
_NAMESPACE = UUID("6f1c2a52-8d0e-4c43-9a55-6c1f0e2b9d10")
_SEMENTE: tuple[tuple[str, tuple[tuple[str, tuple[str, str] | None], ...]], ...] = (
    (
        "Cães",
        tuple(
            (n, None)
            for n in (
                "Ração",
                "Petiscos e Ossos",
                "Tapetes, Fraldas e Banheiros",
                "Farmácia",
                "Brinquedos",
                "Coleiras, Guias e Peitorais",
                "Beleza e Limpeza",
                "Camas e Cobertores",
                "Casas e Tocas",
                "Acessórios de Alimentação",
                "Acessórios de Transporte",
                "Portões, Grades e Escadas",
                "Roupas",
            )
        ),
    ),
    (
        "Gatos",
        tuple(
            (n, None)
            for n in (
                "Ração",
                "Petiscos",
                "Areias e Banheiros",
                "Farmácia",
                "Brinquedos e Arranhadores",
                "Coleiras, Guias e Peitorais",
                "Beleza e Limpeza",
                "Camas e Cobertores",
                "Casas e Tocas",
                "Acessórios de Alimentação",
                "Caixas de Transporte",
                "Telas e Proteção",
            )
        ),
    ),
    (
        "Pássaros",
        tuple(
            (n, None)
            for n in (
                "Rações e Sementes",
                "Petiscos e Frutas",
                "Gaiolas e Viveiros",
                "Brinquedos e Poleiros",
                "Comedouros e Bebedouros",
                "Higiene e Limpeza",
                "Saúde e Suplementos",
                "Acessórios de Transporte",
            )
        ),
    ),
    (
        "Peixes",
        tuple(
            (n, None)
            for n in (
                "Ração",
                "Aquários e Beteiras",
                "Filtros e Bombas",
                "Decoração e Plantas",
                "Substratos e Cascalhos",
                "Iluminação e Aquecimento",
                "Tratamento da Água",
                "Saúde e Cuidados",
                "Acessórios de Alimentação",
            )
        ),
    ),
    (
        "Outros Pets",
        tuple(
            (n, None)
            for n in (
                "Rações e Alimentos",
                "Petiscos",
                "Gaiolas, Cercados e Terrários",
                "Camas, Tocas e Ninhos",
                "Brinquedos e Exercício",
                "Higiene e Forração",
                "Comedouros e Bebedouros",
                "Saúde e Suplementos",
                "Acessórios de Transporte",
            )
        ),
    ),
    (
        "Rações",
        (
            ("Ração para cães", ("Cães", "Ração")),
            ("Ração para gatos", ("Gatos", "Ração")),
            ("Rações e Sementes para pássaros", ("Pássaros", "Rações e Sementes")),
            ("Ração para peixes", ("Peixes", "Ração")),
            ("Alimentos para outros pets", ("Outros Pets", "Rações e Alimentos")),
            ("Petiscos e Ossos para cães", ("Cães", "Petiscos e Ossos")),
            ("Petiscos para gatos", ("Gatos", "Petiscos")),
            ("Petiscos para pássaros", ("Pássaros", "Petiscos e Frutas")),
            ("Petiscos para outros pets", ("Outros Pets", "Petiscos")),
        ),
    ),
    (
        "Higiene",
        (
            ("Shampoos e Condicionadores", None),
            ("Escovas e Pentes", None),
            ("Tapetes, Fraldas e Banheiros", ("Cães", "Tapetes, Fraldas e Banheiros")),
            ("Areias e Banheiros", ("Gatos", "Areias e Banheiros")),
            ("Higiene Bucal", None),
            ("Limpeza de Ambientes", None),
            ("Higiene para pássaros", ("Pássaros", "Higiene e Limpeza")),
            ("Tratamento da Água", ("Peixes", "Tratamento da Água")),
            ("Higiene e Forração para outros pets", ("Outros Pets", "Higiene e Forração")),
        ),
    ),
    (
        "Brinquedos",
        (
            ("Brinquedos para cães", ("Cães", "Brinquedos")),
            ("Brinquedos e Arranhadores para gatos", ("Gatos", "Brinquedos e Arranhadores")),
            ("Brinquedos e Poleiros para pássaros", ("Pássaros", "Brinquedos e Poleiros")),
            ("Brinquedos e Exercício para outros pets", ("Outros Pets", "Brinquedos e Exercício")),
        ),
    ),
)


def _id_categoria(nome: str) -> UUID:
    return uuid5(_NAMESPACE, f"categoria:{nome}")


def _id_subcategoria(categoria: str, nome: str) -> UUID:
    return uuid5(_NAMESPACE, f"subcategoria:{categoria}:{nome}")


def _linhas_semente() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Linhas de ``categorias`` e ``subcategorias``; as que apontam vêm depois das apontadas."""
    cats = [
        {"id": _id_categoria(nome), "nome": nome, "ordem": ordem}
        for ordem, (nome, _) in enumerate(_SEMENTE, start=1)
    ]
    subs = [
        {
            "id": _id_subcategoria(categoria, nome),
            "categoria_id": _id_categoria(categoria),
            "nome": nome,
            "ordem": ordem,
            "associada_a_id": _id_subcategoria(*ligada) if ligada else None,
        }
        for categoria, itens in _SEMENTE
        for ordem, (nome, ligada) in enumerate(itens, start=1)
    ]
    subs.sort(key=lambda s: s["associada_a_id"] is not None)
    return cats, subs


def _semear_taxonomia() -> None:
    """Seção 8 das regras de negócio (taxonomia inicial, com ids estáveis). Estado de 15/12
    (Lote 0): cada seção geral aponta para uma subcategoria do animal; a migração 0003
    (ADR-005) move esses pares para a tabela de ligações."""
    categorias = sa.table(
        "categorias",
        sa.column("id", sa.Uuid),
        sa.column("nome", sa.String),
        sa.column("ordem", sa.Integer),
    )
    subcategorias = sa.table(
        "subcategorias",
        sa.column("id", sa.Uuid),
        sa.column("categoria_id", sa.Uuid),
        sa.column("nome", sa.String),
        sa.column("ordem", sa.Integer),
        sa.column("associada_a_id", sa.Uuid),
    )
    linhas_categorias, linhas_subcategorias = _linhas_semente()
    op.bulk_insert(categorias, linhas_categorias)
    op.bulk_insert(subcategorias, linhas_subcategorias)


def downgrade() -> None:
    for tabela in (
        "produtos",
        "subcategorias",
        "sessoes_admin",
        "registros_auditoria",
        "contas_admin",
        "categorias",
    ):
        op.drop_table(tabela)
    op.execute("DROP FUNCTION IF EXISTS dogmania_normalizar(text)")
