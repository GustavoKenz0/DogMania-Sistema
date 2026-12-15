from __future__ import annotations

import logging
from collections.abc import Callable

from dogmania.application.ports.inbound.fundacao import (
    EstadoProntidao,
    ObterDadosLojaPort,
    VerificarProntidaoPort,
)
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort
from dogmania.config.loja import DadosLoja

log = logging.getLogger(__name__)


class ObterDadosLoja(ObterDadosLojaPort):
    def __init__(self, dados: DadosLoja) -> None:
        self._dados = dados

    def executar(self) -> DadosLoja:
        return self._dados


class VerificarProntidao(VerificarProntidaoPort):
    """Pronto = o banco responde e a taxonomia existe (o catálogo consegue montar a tela).

    Qualquer falha vira INDISPONIVEL, nunca "normal" (F18)."""

    def __init__(self, uow_factory: Callable[[], UnitOfWorkPort]) -> None:
        self._uow_factory = uow_factory

    def executar(self) -> EstadoProntidao:
        try:
            with self._uow_factory() as uow:
                tem_categorias = bool(uow.categorias.listar())
        except Exception:
            log.warning("prontidão: falha ao consultar o banco", exc_info=True)
            return EstadoProntidao.INDISPONIVEL
        return EstadoProntidao.PRONTO if tem_categorias else EstadoProntidao.INDISPONIVEL
