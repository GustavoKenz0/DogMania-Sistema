from __future__ import annotations

import secrets
from datetime import datetime, timedelta

from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.ports.outbound.servicos import (
    ArmazenamentoImagemPort,
    FalhaEnvioEmail,
    FormatoImagem,
    MensagemEmail,
    NotificadorEmailPort,
    SessaoAdminPort,
)
from dogmania.domain.conta import AdminAutenticado


class RelogioFixo(RelogioPort):
    def __init__(self, instante: datetime) -> None:
        if instante.tzinfo is None:
            raise ValueError("use datetime com fuso")
        self._instante = instante

    def agora(self) -> datetime:
        return self._instante

    def avancar(self, quanto: timedelta) -> None:
        self._instante += quanto


class SessaoAdminEmMemoria(SessaoAdminPort):
    """Dublê do Lote 0 para ``require_admin``. Só aceita tokens criados por ``criar``.

    É também a implementação "falsa" usada até o Lote 1A: sem token configurado, nenhuma
    requisição administrativa passa (negação por padrão).
    """

    def __init__(self) -> None:
        self._sessoes: dict[str, AdminAutenticado] = {}

    def criar(self, admin: AdminAutenticado, token: str | None = None) -> str:
        token = token or secrets.token_urlsafe(32)
        self._sessoes[token] = admin
        return token

    def validar(self, token: str, agora: datetime) -> AdminAutenticado | None:
        return self._sessoes.get(token)

    def encerrar(self, token: str) -> None:
        self._sessoes.pop(token, None)


class ArmazenamentoImagemEmMemoria(ArmazenamentoImagemPort):
    def __init__(self, url_base: str = "/imagens") -> None:
        self.arquivos: dict[str, bytes] = {}
        self._url_base = url_base.rstrip("/")

    def salvar(self, conteudo: bytes, formato: FormatoImagem) -> str:
        chave = f"produtos/{secrets.token_hex(16)}.{formato.value}"
        self.arquivos[chave] = conteudo
        return chave

    def remover(self, chave: str) -> None:
        self.arquivos.pop(chave, None)

    def url_publica(self, chave: str) -> str:
        return f"{self._url_base}/{chave}"


class NotificadorEmailEmMemoria(NotificadorEmailPort):
    def __init__(self) -> None:
        self.enviadas: list[MensagemEmail] = []
        self.falhar = False

    def enviar(self, mensagem: MensagemEmail) -> None:
        if self.falhar:
            raise FalhaEnvioEmail("falha simulada do provedor de e-mail")
        self.enviadas.append(mensagem)
