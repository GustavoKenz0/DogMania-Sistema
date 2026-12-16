"""Ligações múltiplas entre subcategorias (RN-12, Lote 1C, ADR-005).

Troca a coluna ``subcategorias.associada_a_id`` (uma ligação por subcategoria) pela tabela
``ligacoes_subcategorias`` (várias, nos dois sentidos), copiando os pares existentes — entre
eles os 18 da semente.

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-15
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ligacoes_subcategorias",
        sa.Column("subcategoria_a_id", sa.Uuid(), nullable=False),
        sa.Column("subcategoria_b_id", sa.Uuid(), nullable=False),
        sa.CheckConstraint(
            "subcategoria_a_id < subcategoria_b_id",
            name=op.f("ck_ligacoes_subcategorias_par_ordenado"),
        ),
        sa.ForeignKeyConstraint(
            ["subcategoria_a_id"],
            ["subcategorias.id"],
            name=op.f("fk_ligacoes_subcategorias_subcategoria_a_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["subcategoria_b_id"],
            ["subcategorias.id"],
            name=op.f("fk_ligacoes_subcategorias_subcategoria_b_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint(
            "subcategoria_a_id", "subcategoria_b_id", name=op.f("pk_ligacoes_subcategorias")
        ),
    )
    op.create_index(
        "ix_ligacoes_subcategorias_subcategoria_b_id",
        "ligacoes_subcategorias",
        ["subcategoria_b_id"],
        unique=False,
    )
    op.execute(
        "INSERT INTO ligacoes_subcategorias (subcategoria_a_id, subcategoria_b_id) "
        "SELECT least(id, associada_a_id), greatest(id, associada_a_id) FROM subcategorias "
        "WHERE associada_a_id IS NOT NULL AND associada_a_id <> id "
        "ON CONFLICT DO NOTHING"
    )
    op.drop_constraint(op.f("fk_subcategorias_associada_a_id"), "subcategorias", type_="foreignkey")
    op.drop_column("subcategorias", "associada_a_id")


def downgrade() -> None:
    """Volta à coluna única: cada subcategoria aponta para uma das suas ligadas (a de menor
    id). Com mais de uma ligação por subcategoria, as demais se perdem."""
    op.add_column("subcategorias", sa.Column("associada_a_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_subcategorias_associada_a_id"),
        "subcategorias",
        "subcategorias",
        ["associada_a_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.execute(
        "UPDATE subcategorias s SET associada_a_id = l.outra FROM ("
        " SELECT DISTINCT ON (sub) sub, outra FROM ("
        "  SELECT subcategoria_a_id AS sub, subcategoria_b_id AS outra"
        "  FROM ligacoes_subcategorias"
        "  UNION ALL SELECT subcategoria_b_id, subcategoria_a_id FROM ligacoes_subcategorias"
        " ) pares ORDER BY sub, outra"
        ") l WHERE s.id = l.sub"
    )
    op.drop_index(
        "ix_ligacoes_subcategorias_subcategoria_b_id", table_name="ligacoes_subcategorias"
    )
    op.drop_table("ligacoes_subcategorias")
