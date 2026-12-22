"""Alertas operacionais: monitor do worker e painel (F15 · Lote 3 · RN-40 · ADR-010)."""

from __future__ import annotations

import logging
from dataclasses import replace
from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from dogmania.application.ports.inbound.monitoramento import (
    ConsultarAlertasPort,
    PainelAlertasVista,
    VerificarSistemaPort,
)
from dogmania.application.ports.outbound.monitoramento import (
    ConsultaAlertasPort,
    EstadoLocal,
    EstadoLocalPort,
    MonitoramentoRepositoryPort,
    ResultadoSonda,
    SondaSitePort,
)
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.ports.outbound.servicos import (
    FalhaEnvioEmail,
    MensagemEmail,
    NotificadorEmailPort,
)
from dogmania.application.use_cases.comum import infraestrutura
from dogmania.domain.monitoramento import (
    LIMITE_EVENTOS_PAINEL,
    PRAZO_REENVIO_EMAIL,
    Componente,
    Evento,
    InfoBackup,
    Situacao,
    TipoEvento,
    avaliar_backup,
    estado_geral,
)

log = logging.getLogger(__name__)
BRASILIA = ZoneInfo("America/Sao_Paulo")
BANCO_FORA = "sem resposta às consultas."


class ConsultarAlertas(ConsultarAlertasPort):
    def __init__(
        self, consulta: ConsultaAlertasPort, relogio: RelogioPort, email_configurado: bool
    ) -> None:
        self._consulta = consulta
        self._relogio = relogio
        self._email_configurado = email_configurado

    def executar(self) -> PainelAlertasVista:
        with infraestrutura("consultar alertas"):
            situacoes = self._consulta.situacoes()
            eventos = self._consulta.eventos_recentes(LIMITE_EVENTOS_PAINEL)
        estado, verificado_em = estado_geral(
            situacoes, self._relogio.agora(), self._email_configurado
        )
        return PainelAlertasVista(estado, verificado_em, eventos)


def _mensagem(evento: Evento, destinatario: str) -> MensagemEmail:
    quando = evento.ocorrido_em.astimezone(BRASILIA).strftime("%d/%m/%Y às %H:%M")
    if evento.tipo is TipoEvento.FALHA:
        fim = "Você receberá outro e-mail quando o problema for resolvido."
    else:
        fim = "O problema foi resolvido."
    corpo = (
        f"{evento.descricao}\n\nQuando: {quando} (horário de Brasília).\n{fim}\n\n"
        "Detalhes na tela Alertas do painel da Dogmania."
    )
    return MensagemEmail(destinatario=destinatario, assunto=evento.assunto, corpo_texto=corpo)


def _retomar(situacao: Situacao) -> Situacao:
    """Alerta aberto continua aberto; contagem incompleta recomeça. Ao subir a pilha, o worker pode
    conferir antes de o site estar pronto: essa falha não soma com uma de antes do reinício."""
    return situacao if situacao.em_falha else replace(situacao, falhas_seguidas=0)


class VerificarSistema(VerificarSistemaPort):
    """Um ciclo por minuto no worker. O estado fica em memória e é gravado no banco a cada ciclo;
    com o banco fora, os eventos esperam na memória e o e-mail sai mesmo assim. A cópia local
    (``EstadoLocalPort``) sobrevive a um reinício do worker com o banco fora."""

    def __init__(
        self,
        repositorio: MonitoramentoRepositoryPort,
        site: SondaSitePort,
        notificador: NotificadorEmailPort,
        relogio: RelogioPort,
        destinatario: str | None,
        estado_local: EstadoLocalPort,
    ) -> None:
        self._repo = repositorio
        self._site = site
        self._notificador = notificador
        self._relogio = relogio
        self._destinatario = destinatario
        self._local = estado_local
        self._iniciado = False
        self._situacoes: dict[Componente, Situacao] = {}
        self._carregado = False
        self._pendentes: dict[UUID, Evento] = {}

    def _carregar(self, agora: datetime) -> None:
        """Recupera os alertas abertos antes do reinício: da cópia local, a mais nova, ou do banco,
        na primeira vez que ele responder."""
        if not self._iniciado:
            self._iniciado = True
            local = self._local.ler()
            if local is not None and {s.componente for s in local.situacoes} == set(Componente):
                self._situacoes = {s.componente: _retomar(s) for s in local.situacoes}
                self._pendentes = {e.id: e for e in local.pendentes}
                self._carregado = True
        if self._carregado:
            return
        try:
            guardadas = {s.componente: _retomar(s) for s in self._repo.situacoes()}
        except Exception:
            log.warning("monitor: estado anterior indisponível; segue sem ele", exc_info=True)
            guardadas = {}
        else:
            self._carregado = True
        for componente in Componente:
            atual = self._situacoes.get(componente)
            guardada = guardadas.get(componente)
            if atual is None:
                self._situacoes[componente] = guardada or Situacao.nova(componente, agora)
            elif guardada is not None and guardada.em_falha and not atual.em_falha:
                # Alerta aberto antes do reinício: continua aberto até a recuperação.
                self._situacoes[componente] = guardada
            elif guardada is not None:
                # O prazo de "nunca houve cópia" não recomeça a cada reinício.
                inicio = min(atual.iniciada_em, guardada.iniciada_em)
                self._situacoes[componente] = replace(atual, iniciada_em=inicio)

    def _guardar_local(self) -> None:
        self._local.guardar(
            EstadoLocal(list(self._situacoes.values()), list(self._pendentes.values()))
        )

    def _sondar_site(self) -> ResultadoSonda:
        try:
            return self._site.verificar()
        except Exception:
            # Defesa: um erro da sonda não pode impedir a conferência do banco e do backup.
            log.exception("monitor: a sonda do site falhou")
            return ResultadoSonda(False, "a verificação do site falhou.")

    def _registrar(self, componente: Componente, ok: bool, detalhe: str, agora: datetime) -> None:
        situacao, evento = self._situacoes[componente].registrar(ok, detalhe, agora)
        self._situacoes[componente] = situacao
        if evento is not None:
            log.warning("alerta: %s", evento.descricao)
            self._pendentes[evento.id] = evento

    def _avisar(self, agora: datetime, banco_ok: bool) -> None:
        if not self._destinatario:
            return
        candidatos = dict(self._pendentes)
        if banco_ok:
            try:
                for evento in self._repo.eventos_sem_email(agora - PRAZO_REENVIO_EMAIL):
                    candidatos.setdefault(evento.id, evento)
            except Exception:
                log.warning("monitor: não foi possível ler e-mails pendentes", exc_info=True)
        for evento in sorted(candidatos.values(), key=lambda e: e.ocorrido_em):
            if evento.email_enviado or agora - evento.ocorrido_em > PRAZO_REENVIO_EMAIL:
                continue
            try:
                self._notificador.enviar(_mensagem(evento, self._destinatario))
            except FalhaEnvioEmail:
                log.warning(
                    "alerta: e-mail não enviado (%s); nova tentativa no próximo ciclo",
                    evento.assunto,
                )
                continue
            self._pendentes[evento.id] = evento.com_email_enviado()
            self._guardar_local()

    def executar(self) -> None:
        agora = self._relogio.agora()
        self._carregar(agora)
        site = self._sondar_site()
        self._registrar(Componente.SITE, site.ok, site.detalhe, agora)
        info: InfoBackup | None
        try:
            info = self._repo.info_backup()
        except Exception:
            log.warning("monitor: banco inacessível", exc_info=True)
            info = None
        self._registrar(Componente.BANCO, info is not None, BANCO_FORA, agora)
        if info is not None:
            ok, detalhe = avaliar_backup(
                info, agora, self._situacoes[Componente.BACKUP].iniciada_em
            )
            self._registrar(Componente.BACKUP, ok, detalhe, agora)
        self._guardar_local()
        self._avisar(agora, info is not None)
        if info is not None:
            try:
                self._repo.gravar(list(self._situacoes.values()), list(self._pendentes.values()))
            except Exception:
                log.warning(
                    "monitor: não foi possível gravar; tenta no próximo ciclo", exc_info=True
                )
            else:
                self._pendentes.clear()
                self._guardar_local()
