"""Até 6 fotos por produto: a principal e uma lista com as outras (RN-14, ADR-013).

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-23
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "produtos", sa.Column("imagens_extras", JSONB(), server_default="[]", nullable=False)
    )
    op.create_check_constraint(
        op.f("ck_produtos_imagens_extras_limite"),
        "produtos",
        "jsonb_typeof(imagens_extras) = 'array' and jsonb_array_length(imagens_extras) <= 5",
    )


def downgrade() -> None:
    """Apaga as fotos extras de todos os produtos. Para voltar só o código, não desfaça a 0007."""
    op.drop_constraint(op.f("ck_produtos_imagens_extras_limite"), "produtos", type_="check")
    op.drop_column("produtos", "imagens_extras")
