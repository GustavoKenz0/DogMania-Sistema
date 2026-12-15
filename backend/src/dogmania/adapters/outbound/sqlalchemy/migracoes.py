"""Aplica e desfaz as migrações Alembic por código (CLI: ``python -m dogmania.migrar``)."""

from __future__ import annotations

from pathlib import Path

from alembic import command
from alembic.config import Config

PASTA_ALEMBIC = Path(__file__).parent / "alembic"


def configuracao(url_banco: str) -> Config:
    config = Config()
    config.set_main_option("script_location", str(PASTA_ALEMBIC))
    config.set_main_option("sqlalchemy.url", url_banco.replace("%", "%%"))
    return config


def aplicar_migracoes(url_banco: str, alvo: str = "head") -> None:
    command.upgrade(configuracao(url_banco), alvo)


def desfazer_migracoes(url_banco: str, alvo: str = "base") -> None:
    command.downgrade(configuracao(url_banco), alvo)
