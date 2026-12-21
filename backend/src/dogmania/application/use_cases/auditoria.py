"""Histórico de alterações e expurgo de 14 dias (F14 · Lote 2C · RN-38 · ADR-009)."""

from __future__ import annotations

import logging
from datetime import datetime

from dogmania.application.ports.inbound.auditoria import (
    ConsultaHistorico,
    ConsultarHistoricoPort,
    ExpurgarAuditoriaPort,
    PaginaHistorico,
)
from dogmania.application.ports.outbound.consultas import ConsultaAuditoriaPort, FiltroAuditoria
from dogmania.application.ports.outbound.paginacao import PedidoPagina
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.use_cases.comum import infraestrutura
from dogmania.domain.auditoria import RETENCAO_AUDITORIA
from dogmania.domain.erros import ValorInvalido

log = logging.getLogger(__name__)


def _com_fuso(campo: str, valor: datetime | None) -> datetime | None:
    if valor is not None and valor.utcoffset() is None:
        raise ValorInvalido(campo, "informe a data com o fuso horário (ex.: -03:00).")
    return valor


class ConsultarHistorico(ConsultarHistoricoPort):
    def __init__(self, consulta: ConsultaAuditoriaPort, relogio: RelogioPort) -> None:
        self._consulta = consulta
        self._relogio = relogio

    def executar(self, consulta: ConsultaHistorico) -> PaginaHistorico:
        inicio = _com_fuso("inicio", consulta.inicio)
        fim = _com_fuso("fim", consulta.fim)
        if inicio is not None and fim is not None and fim < inicio:
            raise ValorInvalido("fim", "precisa ser igual ou posterior ao início.")
        # O expurgo pode estar atrasado: a janela de 14 dias vale aqui também (RN-38).
        janela = self._relogio.agora() - RETENCAO_AUDITORIA
        filtro = FiltroAuditoria(
            inicio=max(inicio, janela) if inicio is not None else janela,
            fim=fim,
            acao=consulta.acao,
            tipo_item=consulta.tipo_item,
            item_id=consulta.item_id,
            pagina=PedidoPagina(consulta.pagina, consulta.tamanho),
        )
        with infraestrutura("consultar histórico"):
            resultado = self._consulta.consultar(filtro)
        return PaginaHistorico(
            itens=resultado.itens,
            total=resultado.total,
            pagina=resultado.pedido.pagina,
            tamanho=resultado.pedido.tamanho,
            total_paginas=resultado.total_paginas,
        )


class ExpurgarAuditoria(ExpurgarAuditoriaPort):
    def __init__(self, consulta: ConsultaAuditoriaPort, relogio: RelogioPort) -> None:
        self._consulta = consulta
        self._relogio = relogio

    def executar(self) -> int:
        limite = self._relogio.agora() - RETENCAO_AUDITORIA
        with infraestrutura("expurgar auditoria"):
            apagados = self._consulta.expurgar_anteriores_a(limite)
        log.info("expurgo da auditoria: %d registro(s) anteriores a %s", apagados, limite)
        return apagados
