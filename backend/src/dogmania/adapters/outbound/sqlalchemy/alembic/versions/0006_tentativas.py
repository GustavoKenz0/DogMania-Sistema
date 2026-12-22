"""Limite de tentativas no banco, para várias instâncias da API (RF-COM-03, ADR-012).

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-22
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "tentativas",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("chave", sa.String(64), nullable=False),
        sa.Column("ocorrido_em", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tentativas")),
    )
    op.create_index("ix_tentativas_chave_ocorrido_em", "tentativas", ["chave", "ocorrido_em"])
    op.create_index("ix_tentativas_ocorrido_em", "tentativas", ["ocorrido_em"])


def downgrade() -> None:
    op.drop_index("ix_tentativas_ocorrido_em", table_name="tentativas")
    op.drop_index("ix_tentativas_chave_ocorrido_em", table_name="tentativas")
    op.drop_table("tentativas")
