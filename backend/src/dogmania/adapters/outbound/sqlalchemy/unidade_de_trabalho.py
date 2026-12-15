from __future__ import annotations

from typing import Self

from sqlalchemy import Connection, Engine

from dogmania.adapters.outbound.sqlalchemy.repositorios import (
    AuditoriaSql,
    CategoriaRepositorySql,
    ContaAdminRepositorySql,
    ProdutoRepositorySql,
    RecuperacaoSenhaSql,
)
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort


class UnitOfWorkSql(UnitOfWorkPort):
    """Uma conexão e uma transação do PostgreSQL por bloco ``with``."""

    def __init__(self, motor: Engine) -> None:
        self._motor = motor
        self._conexao: Connection | None = None

    def __enter__(self) -> Self:
        self._conexao = self._motor.connect()
        self._conexao.begin()
        self.produtos = ProdutoRepositorySql(self._conexao)
        self.categorias = CategoriaRepositorySql(self._conexao)
        self.auditoria = AuditoriaSql(self._conexao)
        self.contas = ContaAdminRepositorySql(self._conexao)
        self.recuperacoes = RecuperacaoSenhaSql(self._conexao)
        return self

    def __exit__(self, *args: object) -> None:
        try:
            self.rollback()
        finally:
            if self._conexao is not None:
                self._conexao.close()
                self._conexao = None

    def _conexao_ativa(self) -> Connection:
        if self._conexao is None:
            raise RuntimeError("use a UnitOfWork dentro de um bloco with")
        return self._conexao

    def commit(self) -> None:
        self._conexao_ativa().commit()

    def rollback(self) -> None:
        conexao = self._conexao
        if conexao is not None and conexao.in_transaction():
            conexao.rollback()


class FabricaUnitOfWorkSql:
    def __init__(self, motor: Engine) -> None:
        self._motor = motor

    def __call__(self) -> UnitOfWorkSql:
        return UnitOfWorkSql(self._motor)
