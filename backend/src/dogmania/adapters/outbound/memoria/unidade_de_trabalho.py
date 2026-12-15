from __future__ import annotations

from dogmania.adapters.outbound.memoria.banco import BancoEmMemoria
from dogmania.adapters.outbound.memoria.repositorios import (
    AuditoriaEmMemoria,
    CategoriaRepositoryEmMemoria,
    ContaAdminRepositoryEmMemoria,
    ProdutoRepositoryEmMemoria,
    RecuperacaoSenhaEmMemoria,
)
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort


class UnitOfWorkEmMemoria(UnitOfWorkPort):
    """Trabalha numa cópia do banco; ``commit`` publica a cópia de uma vez (tudo ou nada)."""

    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco
        self._rascunho = banco.copia()
        self._rascunho.falhar_proximo_commit = False
        self.produtos = ProdutoRepositoryEmMemoria(self._rascunho)
        self.categorias = CategoriaRepositoryEmMemoria(self._rascunho)
        self.auditoria = AuditoriaEmMemoria(self._rascunho)
        self.contas = ContaAdminRepositoryEmMemoria(self._rascunho)
        self.recuperacoes = RecuperacaoSenhaEmMemoria(self._rascunho)

    def commit(self) -> None:
        if self._banco.falhar_proximo_commit:
            self._banco.falhar_proximo_commit = False
            raise ConnectionError("falha simulada ao confirmar a transação")
        self._banco.substituir_por(self._rascunho.copia())

    def rollback(self) -> None:
        """O rascunho é descartado junto com a UnitOfWork; nada a fazer no banco."""
