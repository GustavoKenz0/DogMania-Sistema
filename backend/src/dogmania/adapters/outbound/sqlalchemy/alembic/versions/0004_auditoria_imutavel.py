"""Registros de auditoria imutáveis no banco (RN-38, Lote 2C, ADR-009).

- ``UPDATE`` e ``TRUNCATE`` são sempre recusados.
- ``DELETE`` só passa para registro com mais de 14 dias pelo relógio do banco, com 1 hora de
  folga para diferença entre os relógios do banco e da aplicação.

Protege contra erro de programa, não contra quem tem a senha do dono da tabela: usuários
separados para a API e o worker ficam para o Lote 3.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-21
"""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE FUNCTION dogmania_auditoria_imutavel() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF TG_OP = 'DELETE'
             AND OLD.ocorrido_em < now() - interval '14 days' + interval '1 hour' THEN
            RETURN OLD;
          END IF;
          RAISE EXCEPTION
            'registros de auditoria não mudam nem somem antes de 14 dias (RN-38)'
            USING ERRCODE = 'insufficient_privilege';
        END
        $$
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_registros_auditoria_imutavel
        BEFORE UPDATE OR DELETE ON registros_auditoria
        FOR EACH ROW EXECUTE FUNCTION dogmania_auditoria_imutavel()
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_registros_auditoria_sem_truncate
        BEFORE TRUNCATE ON registros_auditoria
        FOR EACH STATEMENT EXECUTE FUNCTION dogmania_auditoria_imutavel()
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER trg_registros_auditoria_sem_truncate ON registros_auditoria")
    op.execute("DROP TRIGGER trg_registros_auditoria_imutavel ON registros_auditoria")
    op.execute("DROP FUNCTION dogmania_auditoria_imutavel()")
