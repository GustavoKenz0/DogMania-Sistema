"""Envio de e-mail (NotificadorEmailPort). O provedor é escolhido no Lote 3 (ADR-003, 2.4)."""

from __future__ import annotations

import logging
import smtplib
import ssl
from email.message import EmailMessage

from dogmania.application.ports.outbound.servicos import (
    FalhaEnvioEmail,
    MensagemEmail,
    NotificadorEmailPort,
)

log = logging.getLogger(__name__)

PORTA_SSL_DIRETO = 465


class NotificadorEmailSmtp(NotificadorEmailPort):
    """SMTP com TLS obrigatório: STARTTLS na 587 ou TLS direto na 465."""

    def __init__(
        self,
        host: str,
        porta: int,
        remetente: str,
        usuario: str | None = None,
        senha: str | None = None,
        timeout: float = 10.0,
    ) -> None:
        self._host = host
        self._porta = porta
        self._remetente = remetente
        self._usuario = usuario
        self._senha = senha
        self._timeout = timeout

    def _conectar(self) -> smtplib.SMTP:
        contexto = ssl.create_default_context()
        if self._porta == PORTA_SSL_DIRETO:
            return smtplib.SMTP_SSL(
                self._host, self._porta, timeout=self._timeout, context=contexto
            )
        servidor = smtplib.SMTP(self._host, self._porta, timeout=self._timeout)
        servidor.starttls(context=contexto)
        return servidor

    def enviar(self, mensagem: MensagemEmail) -> None:
        email = EmailMessage()
        email["From"] = self._remetente
        email["To"] = mensagem.destinatario
        email["Subject"] = mensagem.assunto
        email.set_content(mensagem.corpo_texto)
        try:
            with self._conectar() as servidor:
                if self._usuario and self._senha:
                    servidor.login(self._usuario, self._senha)
                servidor.send_message(email)
        except (smtplib.SMTPException, OSError) as erro:
            raise FalhaEnvioEmail(type(erro).__name__) from erro


class NotificadorEmailNoLog(NotificadorEmailPort):
    """Só fora de produção, sem SMTP configurado: o e-mail inteiro vai para o log local."""

    def enviar(self, mensagem: MensagemEmail) -> None:
        log.info(
            "e-mail (desenvolvimento) para %s — %s\n%s",
            mensagem.destinatario,
            mensagem.assunto,
            mensagem.corpo_texto,
        )


class NotificadorEmailNaoConfigurado(NotificadorEmailPort):
    """Produção sem SMTP: todo envio falha (e quem chamou registra o aviso)."""

    def enviar(self, mensagem: MensagemEmail) -> None:
        raise FalhaEnvioEmail("SMTP não configurado (DOGMANIA_SMTP_HOST)")
