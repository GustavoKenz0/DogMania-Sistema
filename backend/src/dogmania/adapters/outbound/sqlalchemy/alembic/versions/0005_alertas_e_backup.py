"""Alertas operacionais e execuções de backup (F15, Lote 3, ADR-010).

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-21
"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "situacoes_monitor",
        sa.Column("componente", sa.String(20), nullable=False),
        sa.Column("iniciada_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("em_falha", sa.Boolean(), nullable=False),
        sa.Column("falhas_seguidas", sa.Integer(), nullable=False),
        sa.Column("desde", sa.DateTime(timezone=True), nullable=True),
        sa.Column("verificado_em", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "componente in ('site', 'banco', 'backup')",
            name=op.f("ck_situacoes_monitor_componente_valido"),
        ),
        sa.PrimaryKeyConstraint("componente", name=op.f("pk_situacoes_monitor")),
    )
    op.create_table(
        "eventos_alerta",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tipo", sa.String(20), nullable=False),
        sa.Column("componente", sa.String(20), nullable=False),
        sa.Column("ocorrido_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("descricao", sa.Text(), nullable=False),
        sa.Column("email_enviado", sa.Boolean(), nullable=False),
        sa.CheckConstraint(
            "tipo in ('falha', 'recuperacao')", name=op.f("ck_eventos_alerta_tipo_valido")
        ),
        sa.CheckConstraint(
            "componente in ('site', 'banco', 'backup')",
            name=op.f("ck_eventos_alerta_componente_valido"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_eventos_alerta")),
    )
    op.create_index("ix_eventos_alerta_ocorrido_em", "eventos_alerta", ["ocorrido_em"])
    op.create_table(
        "execucoes_backup",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("iniciado_em", sa.DateTime(timezone=True), nullable=False),
        sa.Column("terminado_em", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sucesso", sa.Boolean(), nullable=False),
        sa.Column("detalhe", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_execucoes_backup")),
    )
    op.create_index("ix_execucoes_backup_iniciado_em", "execucoes_backup", ["iniciado_em"])


def downgrade() -> None:
    op.drop_index("ix_execucoes_backup_iniciado_em", table_name="execucoes_backup")
    op.drop_table("execucoes_backup")
    op.drop_index("ix_eventos_alerta_ocorrido_em", table_name="eventos_alerta")
    op.drop_table("eventos_alerta")
    op.drop_table("situacoes_monitor")
