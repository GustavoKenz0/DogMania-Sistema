"""Links de recuperação de senha (Lote 1A, ADR-003).

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "recuperacoes_senha",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("conta_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("criada_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expira_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("usada_em", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["conta_id"],
            ["contas_admin.id"],
            name=op.f("fk_recuperacoes_senha_conta_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_recuperacoes_senha")),
        sa.UniqueConstraint("token_hash", name=op.f("uq_recuperacoes_senha_token_hash")),
    )
    op.create_index(
        "ix_recuperacoes_senha_conta_id", "recuperacoes_senha", ["conta_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_recuperacoes_senha_conta_id", table_name="recuperacoes_senha")
    op.drop_table("recuperacoes_senha")
