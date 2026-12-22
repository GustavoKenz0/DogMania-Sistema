"""Estado do monitor, eventos de alerta e execuções de backup no PostgreSQL (F15 · ADR-010)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import Engine, delete, func, select
from sqlalchemy.dialects.postgresql import insert

from dogmania.adapters.outbound.sqlalchemy.tabelas import (
    eventos_alerta,
    execucoes_backup,
    situacoes_monitor,
)
from dogmania.application.ports.outbound.monitoramento import MonitoramentoRepositoryPort
from dogmania.domain.monitoramento import (
    Componente,
    Evento,
    ExecucaoBackup,
    InfoBackup,
    Situacao,
    TipoEvento,
)

# Consultas curtas: com o banco travado, o ciclo do monitor não fica preso.
LIMITE = "5s"


def _evento(linha: Any) -> Evento:
    return Evento(
        id=linha.id,
        tipo=TipoEvento(linha.tipo),
        componente=Componente(linha.componente),
        ocorrido_em=linha.ocorrido_em,
        descricao=linha.descricao,
        email_enviado=linha.email_enviado,
    )


def _situacao(linha: Any) -> Situacao:
    return Situacao(
        componente=Componente(linha.componente),
        iniciada_em=linha.iniciada_em,
        em_falha=linha.em_falha,
        falhas_seguidas=linha.falhas_seguidas,
        desde=linha.desde,
        verificado_em=linha.verificado_em,
    )


class MonitoramentoSql(MonitoramentoRepositoryPort):
    def __init__(self, motor: Engine) -> None:
        self._motor = motor

    def _ler(self, consulta: Any) -> list[Any]:
        with self._motor.begin() as conexao:
            # SET LOCAL vale só nesta transação: a conexão volta ao pool sem o limite.
            conexao.exec_driver_sql(f"SET LOCAL statement_timeout = '{LIMITE}'")
            return list(conexao.execute(consulta))

    def situacoes(self) -> list[Situacao]:
        return [_situacao(linha) for linha in self._ler(select(situacoes_monitor))]

    def eventos_recentes(self, limite: int) -> list[Evento]:
        consulta = (
            select(eventos_alerta)
            .order_by(eventos_alerta.c.ocorrido_em.desc(), eventos_alerta.c.id.desc())
            .limit(limite)
        )
        return [_evento(linha) for linha in self._ler(consulta)]

    def eventos_sem_email(self, desde: datetime) -> list[Evento]:
        consulta = select(eventos_alerta).where(
            eventos_alerta.c.email_enviado.is_(False), eventos_alerta.c.ocorrido_em >= desde
        )
        return [_evento(linha) for linha in self._ler(consulta)]

    def info_backup(self) -> InfoBackup:
        t = execucoes_backup
        ultima = self._ler(select(t).order_by(t.c.iniciado_em.desc()).limit(1))
        sucesso = self._ler(
            select(func.max(func.coalesce(t.c.terminado_em, t.c.iniciado_em))).where(t.c.sucesso)
        )
        execucao = None
        if ultima:
            linha = ultima[0]
            execucao = ExecucaoBackup(
                linha.iniciado_em, linha.terminado_em, linha.sucesso, linha.detalhe
            )
        return InfoBackup(ultima=execucao, ultimo_sucesso=sucesso[0][0])

    def gravar(self, situacoes: list[Situacao], eventos: list[Evento]) -> None:
        with self._motor.begin() as conexao:
            conexao.exec_driver_sql(f"SET LOCAL statement_timeout = '{LIMITE}'")
            conexao.execute(delete(situacoes_monitor))
            if situacoes:
                conexao.execute(
                    insert(situacoes_monitor),
                    [
                        {
                            "componente": s.componente.value,
                            "iniciada_em": s.iniciada_em,
                            "em_falha": s.em_falha,
                            "falhas_seguidas": s.falhas_seguidas,
                            "desde": s.desde,
                            "verificado_em": s.verificado_em,
                        }
                        for s in situacoes
                    ],
                )
            for e in eventos:
                novo = insert(eventos_alerta).values(
                    id=e.id,
                    tipo=e.tipo.value,
                    componente=e.componente.value,
                    ocorrido_em=e.ocorrido_em,
                    descricao=e.descricao,
                    email_enviado=e.email_enviado,
                )
                conexao.execute(
                    novo.on_conflict_do_update(
                        index_elements=[eventos_alerta.c.id],
                        set_={"email_enviado": novo.excluded.email_enviado},
                    )
                )
