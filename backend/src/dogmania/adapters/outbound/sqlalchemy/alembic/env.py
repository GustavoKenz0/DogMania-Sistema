from alembic import context
from sqlalchemy import create_engine, pool

from dogmania.adapters.outbound.sqlalchemy.tabelas import metadata

config = context.config


def run_migrations_online() -> None:
    url = config.get_main_option("sqlalchemy.url")
    if not url:
        raise RuntimeError("sqlalchemy.url não configurada")
    motor = create_engine(url, poolclass=pool.NullPool)
    with motor.connect() as conexao:
        context.configure(connection=conexao, target_metadata=metadata)
        with context.begin_transaction():
            context.run_migrations()


run_migrations_online()
