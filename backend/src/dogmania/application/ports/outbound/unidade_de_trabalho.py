from __future__ import annotations

from abc import ABC, abstractmethod
from types import TracebackType
from typing import Self

from dogmania.application.ports.outbound.acesso import (
    ContaAdminRepositoryPort,
    RecuperacaoSenhaRepositoryPort,
)
from dogmania.application.ports.outbound.repositorios import (
    AuditoriaPort,
    CategoriaRepositoryPort,
    ProdutoRepositoryPort,
)


class UnitOfWorkPort(ABC):
    """Uma transação. Sem ``commit()`` explícito, tudo é desfeito ao sair do bloco (RNF-20).

    Uso::

        with uow_factory() as uow:
            uow.produtos.adicionar(produto)
            uow.auditoria.registrar(registro)
            uow.commit()
    """

    produtos: ProdutoRepositoryPort
    categorias: CategoriaRepositoryPort
    auditoria: AuditoriaPort
    contas: ContaAdminRepositoryPort
    recuperacoes: RecuperacaoSenhaRepositoryPort

    def __enter__(self) -> Self:
        return self

    def __exit__(
        self,
        tipo: type[BaseException] | None,
        erro: BaseException | None,
        rastro: TracebackType | None,
    ) -> None:
        self.rollback()

    @abstractmethod
    def commit(self) -> None: ...

    @abstractmethod
    def rollback(self) -> None:
        """Desfaz o que não foi confirmado. Chamar depois de ``commit()`` não faz nada."""
