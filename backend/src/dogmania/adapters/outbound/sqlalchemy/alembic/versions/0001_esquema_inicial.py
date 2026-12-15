"""Esquema inicial e semente da taxonomia (Lote 0).

Migração autocontida: as tabelas estão escritas aqui como eram em 15/12/2026, para que
mudanças futuras em ``tabelas.py`` entrem como novas migrações sem alterar esta.

Revision ID: 0001
Revises:
Create Date: 2026-12-15
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from dogmania.domain.taxonomia_inicial import montar_categorias_iniciais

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


def _semear_taxonomia() -> None:
    """Seção 8 das regras de negócio (taxonomia inicial, com ids estáveis)."""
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
    iniciais = montar_categorias_iniciais()
    op.bulk_insert(
        categorias, [{"id": c.id, "nome": c.nome.valor, "ordem": c.ordem} for c in iniciais]
    )
    # Primeiro as subcategorias dos animais, depois as seções gerais que apontam para elas.
    todas = sorted(
        (s for c in iniciais for s in c.subcategorias), key=lambda s: s.associada_a_id is not None
    )
    op.bulk_insert(
        subcategorias,
        [
            {
                "id": s.id,
                "categoria_id": s.categoria_id,
                "nome": s.nome.valor,
                "ordem": s.ordem,
                "associada_a_id": s.associada_a_id,
            }
            for s in todas
        ],
    )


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
