"""As migrações produzem exatamente o que ``tabelas.py`` descreve (sem migração esquecida)."""

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import Engine

from dogmania.adapters.outbound.sqlalchemy.tabelas import metadata


def test_migracoes_e_tabelas_batem(banco_limpo: Engine) -> None:
    with banco_limpo.connect() as conexao:
        diferencas = compare_metadata(MigrationContext.configure(conexao), metadata)
    # O índice trigram da busca é criado em SQL puro na migração (expressão com função).
    ignorados = {"ix_produtos_busca_trgm"}
    relevantes = [
        d for d in diferencas if not (d[0] == "remove_index" and d[1].name in ignorados)
    ]
    assert relevantes == []
