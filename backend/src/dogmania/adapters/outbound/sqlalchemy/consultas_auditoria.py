"""Histórico de alterações no PostgreSQL (F14 · Lote 2C · ADR-009). Só consultas parametrizadas.

- Consulta: mais recentes primeiro, com o id desempatando (paginação estável), total e página
  no mesmo instante (REPEATABLE READ, só leitura).
- Expurgo: em lotes, cada um na sua transação, para não travar a tabela de uma vez. O banco
  recusa apagar registro com menos de 14 dias (migração 0004); por isso o expurgo também exige
  14 dias pelo relógio do banco. Se o relógio da aplicação adiantar, apaga menos, mas não trava.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import ColumnElement, Engine, delete, func, select, text

from dogmania.adapters.outbound.sqlalchemy import mapeamento as m
from dogmania.adapters.outbound.sqlalchemy.catalogo import DESLOCAMENTO_MAXIMO
from dogmania.adapters.outbound.sqlalchemy.tabelas import registros_auditoria as t
from dogmania.application.ports.outbound.consultas import ConsultaAuditoriaPort, FiltroAuditoria
from dogmania.application.ports.outbound.paginacao import Pagina
from dogmania.domain.auditoria import RegistroAuditoria

LIMITE_DA_CONSULTA = "5s"
LOTE_DO_EXPURGO = 5_000
# Um lote travado não prende o worker: falha, vai para o log e tenta de novo em 5 minutos.
LIMITE_DO_LOTE = "60s"
ESPERA_DA_TRAVA = "5s"
# Mesmo prazo do trigger da migração 0004, no relógio do banco.
_VENCIDO_NO_BANCO = t.c.ocorrido_em < func.now() - text("interval '14 days'")
_ORDEM = (t.c.ocorrido_em.desc(), t.c.id.desc())


def _condicoes(filtro: FiltroAuditoria) -> list[ColumnElement[bool]]:
    condicoes: list[ColumnElement[bool]] = []
    if filtro.inicio is not None:
        condicoes.append(t.c.ocorrido_em >= filtro.inicio)
    if filtro.fim is not None:
        condicoes.append(t.c.ocorrido_em <= filtro.fim)
    if filtro.acao is not None:
        condicoes.append(t.c.acao == filtro.acao.value)
    if filtro.tipo_item is not None:
        condicoes.append(t.c.tipo_item == filtro.tipo_item.value)
    if filtro.item_id is not None:
        condicoes.append(t.c.item_id == filtro.item_id)
    return condicoes


class ConsultaAuditoriaSql(ConsultaAuditoriaPort):
    """Uma conexão curta por operação; erros sobem para o caso de uso (vira 503)."""

    def __init__(self, motor: Engine, lote: int = LOTE_DO_EXPURGO) -> None:
        self._motor = motor
        self._lote = lote

    def consultar(self, filtro: FiltroAuditoria) -> Pagina[RegistroAuditoria]:
        pedido = filtro.pagina
        condicoes = _condicoes(filtro)
        with self._motor.connect() as conexao:
            conexao.execution_options(isolation_level="REPEATABLE READ", postgresql_readonly=True)
            conexao.exec_driver_sql(f"SET LOCAL statement_timeout = '{LIMITE_DA_CONSULTA}'")
            total = int(
                conexao.execute(select(func.count()).select_from(t).where(*condicoes)).scalar_one()
            )
            linhas: list[Any] = []
            if pedido.deslocamento < min(total, DESLOCAMENTO_MAXIMO + 1):
                linhas = list(
                    conexao.execute(
                        select(t)
                        .where(*condicoes)
                        .order_by(*_ORDEM)
                        .limit(pedido.tamanho)
                        .offset(pedido.deslocamento)
                    )
                )
        return Pagina(itens=[m.auditoria_de(linha) for linha in linhas], total=total, pedido=pedido)

    def expurgar_anteriores_a(self, limite: datetime) -> int:
        apagados = 0
        while True:
            alvo = (
                select(t.c.id)
                .where(t.c.ocorrido_em < limite, _VENCIDO_NO_BANCO)
                .limit(self._lote)
                .scalar_subquery()
            )
            with self._motor.begin() as conexao:
                conexao.exec_driver_sql(f"SET LOCAL statement_timeout = '{LIMITE_DO_LOTE}'")
                conexao.exec_driver_sql(f"SET LOCAL lock_timeout = '{ESPERA_DA_TRAVA}'")
                feitos = conexao.execute(delete(t).where(t.c.id.in_(alvo))).rowcount
            apagados += feitos
            if feitos < self._lote:
                return apagados
