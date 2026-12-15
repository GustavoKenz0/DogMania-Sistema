"""Sessões administrativas no PostgreSQL (F07, ADR-003 2.1). Só o hash do token é guardado."""

from __future__ import annotations

import hmac
from datetime import datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import Engine, func, insert, update

from dogmania.adapters.outbound.sqlalchemy.tabelas import contas_admin, sessoes_admin
from dogmania.application.ports.outbound.servicos import (
    SessaoAdminPort,
    SessaoAtiva,
    SessaoCriada,
)
from dogmania.application.tokens import csrf_da_sessao, gerar_token, hash_token
from dogmania.domain.conta import DURACAO_SESSAO, AdminAutenticado, Papel


class SessaoAdminSql(SessaoAdminPort):
    """Cada operação é uma transação curta própria (não participa da UnitOfWork)."""

    def __init__(self, motor: Engine, duracao: timedelta = DURACAO_SESSAO) -> None:
        self._motor = motor
        self._duracao = duracao

    def criar(self, admin: AdminAutenticado, agora: datetime) -> SessaoCriada:
        token = gerar_token()
        expira_em = agora + self._duracao
        with self._motor.begin() as conexao:
            conexao.execute(
                insert(sessoes_admin).values(
                    id=uuid4(),
                    token_hash=hash_token(token),
                    conta_id=admin.conta_id,
                    criada_em=agora,
                    expira_em=expira_em,
                    ultimo_uso_em=agora,
                )
            )
        return SessaoCriada(token=token, csrf=csrf_da_sessao(token), expira_em=expira_em)

    def obter(self, token: str, agora: datetime) -> SessaoAtiva | None:
        """Confere e renova num só UPDATE: sessão aberta, não vencida e conta ativa (RN-44)."""
        expira_em = agora + self._duracao
        with self._motor.begin() as conexao:
            linha = conexao.execute(
                update(sessoes_admin)
                .where(
                    sessoes_admin.c.token_hash == hash_token(token),
                    sessoes_admin.c.encerrada_em.is_(None),
                    sessoes_admin.c.expira_em > agora,
                    sessoes_admin.c.conta_id == contas_admin.c.id,
                    contas_admin.c.ativa.is_(True),
                )
                .values(expira_em=expira_em, ultimo_uso_em=agora)
                .returning(sessoes_admin.c.conta_id, contas_admin.c.papel)
            ).first()
        if linha is None:
            return None
        admin = AdminAutenticado(conta_id=linha.conta_id, papel=Papel(linha.papel))
        return SessaoAtiva(admin=admin, csrf=csrf_da_sessao(token), expira_em=expira_em)

    def csrf_confere(self, token: str, csrf: str) -> bool:
        return hmac.compare_digest(csrf_da_sessao(token), csrf)

    def encerrar(self, token: str) -> None:
        with self._motor.begin() as conexao:
            conexao.execute(
                update(sessoes_admin)
                .where(
                    sessoes_admin.c.token_hash == hash_token(token),
                    sessoes_admin.c.encerrada_em.is_(None),
                )
                .values(encerrada_em=func.now())
            )

    def encerrar_da_conta(self, conta_id: UUID) -> None:
        with self._motor.begin() as conexao:
            conexao.execute(
                update(sessoes_admin)
                .where(sessoes_admin.c.conta_id == conta_id, sessoes_admin.c.encerrada_em.is_(None))
                .values(encerrada_em=func.now())
            )
