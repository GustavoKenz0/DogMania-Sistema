"""F15 no PostgreSQL: estado do monitor, eventos e execuções de backup (Lote 3 · ADR-010)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import Engine, text

from dogmania.adapters.outbound.memoria import (
    EstadoLocalEmMemoria,
    NotificadorEmailEmMemoria,
    RelogioFixo,
    SondaSiteFalsa,
)
from dogmania.adapters.outbound.sqlalchemy.monitoramento import MonitoramentoSql
from dogmania.application.use_cases.monitoramento import ConsultarAlertas, VerificarSistema
from dogmania.domain.monitoramento import Componente, EstadoGeral, Evento, Situacao, TipoEvento


def registrar_backup(motor: Engine, quando: datetime, sucesso: bool, detalhe: str) -> None:
    """O serviço de backup grava assim, com psql (deploy/backup/dogmania-backup.sh)."""
    with motor.begin() as c:
        c.execute(
            text(
                "insert into execucoes_backup (iniciado_em, terminado_em, sucesso, detalhe) "
                "values (:i, :t, :s, :d)"
            ),
            {"i": quando, "t": quando + timedelta(minutes=3), "s": sucesso, "d": detalhe},
        )


def test_ciclo_completo_com_reinicio(banco_limpo: Engine) -> None:
    agora = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
    relogio = RelogioFixo(agora)
    registrar_backup(banco_limpo, agora - timedelta(hours=2), True, "ok")
    site, email = SondaSiteFalsa(), NotificadorEmailEmMemoria()
    repo = MonitoramentoSql(banco_limpo)
    verificar = VerificarSistema(
        repo, site, email, relogio, "r@exemplo.com", EstadoLocalEmMemoria()
    )
    site.falhar("A página inicial respondeu 502.")
    for _ in range(3):
        verificar.executar()
        relogio.avancar(timedelta(minutes=1))
    # Reinício do worker: o alerta aberto vem do banco, sem novo e-mail.
    verificar = VerificarSistema(
        MonitoramentoSql(banco_limpo), site, email, relogio, "r@exemplo.com", EstadoLocalEmMemoria()
    )
    verificar.executar()
    site.voltar()
    relogio.avancar(timedelta(minutes=1))
    verificar.executar()
    assert [m.assunto for m in email.enviadas] == [
        "[Dogmania] Falha: site fora do ar",
        "[Dogmania] Recuperado: site",
    ]
    painel = ConsultarAlertas(repo, relogio, email_configurado=True).executar()
    assert painel.estado is EstadoGeral.NORMAL
    assert painel.verificado_em == relogio.agora()
    assert [(e.tipo, e.componente, e.email_enviado) for e in painel.eventos] == [
        (TipoEvento.RECUPERACAO, Componente.SITE, True),
        (TipoEvento.FALHA, Componente.SITE, True),
    ]


def test_email_reenviado_atualiza_o_evento_gravado(banco_limpo: Engine) -> None:
    agora = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
    relogio = RelogioFixo(agora)
    repo = MonitoramentoSql(banco_limpo)
    site, email = SondaSiteFalsa(), NotificadorEmailEmMemoria()
    verificar = VerificarSistema(
        repo, site, email, relogio, "r@exemplo.com", EstadoLocalEmMemoria()
    )
    registrar_backup(banco_limpo, agora - timedelta(hours=30), True, "ok")
    email.falhar = True
    verificar.executar()
    with banco_limpo.connect() as c:
        assert c.execute(text("select email_enviado from eventos_alerta")).scalar_one() is False
    email.falhar = False
    relogio.avancar(timedelta(minutes=1))
    verificar.executar()
    with banco_limpo.connect() as c:
        linhas = c.execute(text("select componente, email_enviado from eventos_alerta")).all()
    assert [tuple(linha) for linha in linhas] == [("backup", True)]
    assert len(email.enviadas) == 1


def test_ultima_execucao_de_backup_com_falha(banco_limpo: Engine) -> None:
    agora = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
    registrar_backup(banco_limpo, agora - timedelta(hours=25), True, "ok")
    registrar_backup(banco_limpo, agora - timedelta(hours=1), False, "pg_dump falhou")
    info = MonitoramentoSql(banco_limpo).info_backup()
    assert info.ultima is not None and not info.ultima.sucesso
    assert info.ultima.detalhe == "pg_dump falhou"
    assert info.ultimo_sucesso == agora - timedelta(hours=25) + timedelta(minutes=3)


def test_sem_nenhum_backup(banco_limpo: Engine) -> None:
    info = MonitoramentoSql(banco_limpo).info_backup()
    assert (info.ultima, info.ultimo_sucesso) == (None, None)


def test_situacoes_eventos_ordem_e_filtro(banco_limpo: Engine) -> None:
    agora = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
    repo = MonitoramentoSql(banco_limpo)
    situacao = Situacao(Componente.SITE, agora - timedelta(days=1), True, 3, agora, agora)
    eventos = [
        Evento(UUID(int=n), TipoEvento.FALHA, Componente.SITE, quando, "x")
        for n, quando in ((1, agora), (2, agora), (3, agora - timedelta(hours=2)))
    ]
    repo.gravar([situacao], eventos)
    assert repo.situacoes() == [situacao]
    assert [e.id.int for e in repo.eventos_recentes(30)] == [2, 1, 3]
    assert [e.id.int for e in repo.eventos_recentes(1)] == [2]
    assert {e.id.int for e in repo.eventos_sem_email(agora - timedelta(hours=1))} == {1, 2}
