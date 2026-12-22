"""Limite de tentativas no banco (RF-COM-03, ADR-003 2.3, ADR-012).

Com várias instâncias da API, contar na memória daria a cada uma o seu próprio limite."""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta

from sqlalchemy import Engine, delete, insert, select

from dogmania.adapters.outbound.sqlalchemy.tabelas import tentativas
from dogmania.application.ports.outbound.acesso import JanelaLimite, LimitadorTentativasPort

# Maior que qualquer janela em uso: o que passou disso não conta para limite nenhum.
RETENCAO = timedelta(days=1)


def _resumo(chave: str) -> str:
    """A chave traz IP ou e-mail: a tabela guarda só o resumo."""
    return hashlib.sha256(chave.encode()).hexdigest()


class LimitadorTentativasSql(LimitadorTentativasPort):
    def __init__(self, motor: Engine) -> None:
        self._motor = motor

    def espera(self, chave: str, regra: JanelaLimite, agora: datetime) -> timedelta | None:
        """A tentativa que ocupa a última vaga é a que precisa sair da janela."""
        consulta = (
            select(tentativas.c.ocorrido_em)
            .where(
                tentativas.c.chave == _resumo(chave),
                tentativas.c.ocorrido_em > agora - regra.janela,
            )
            .order_by(tentativas.c.ocorrido_em.desc())
            .offset(regra.limite - 1)
            .limit(1)
        )
        with self._motor.connect() as conexao:
            ocorrido_em: datetime | None = conexao.execute(consulta).scalar()
        return None if ocorrido_em is None else ocorrido_em + regra.janela - agora

    def registrar(self, chave: str, regra: JanelaLimite, agora: datetime) -> None:
        with self._motor.begin() as conexao:
            conexao.execute(delete(tentativas).where(tentativas.c.ocorrido_em < agora - RETENCAO))
            conexao.execute(insert(tentativas).values(chave=_resumo(chave), ocorrido_em=agora))

    def limpar(self, chave: str) -> None:
        with self._motor.begin() as conexao:
            conexao.execute(delete(tentativas).where(tentativas.c.chave == _resumo(chave)))
