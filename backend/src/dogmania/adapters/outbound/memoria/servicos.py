from __future__ import annotations

import hmac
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
    SessaoCriada,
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


DURACAO_SESSAO_FALSA = timedelta(hours=8)


class SessaoAdminEmMemoria(SessaoAdminPort):
    """Dublê do Lote 0 para ``require_admin``. Só aceita tokens criados por ``criar``.

    É também a implementação "falsa" usada até o Lote 1A: sem token configurado, nenhuma
    requisição administrativa passa (negação por padrão).
    """

    def __init__(self) -> None:
        self._sessoes: dict[str, tuple[AdminAutenticado, str, datetime]] = {}

    def criar(
        self,
        admin: AdminAutenticado,
        agora: datetime,
        token: str | None = None,
        csrf: str | None = None,
        duracao: timedelta = DURACAO_SESSAO_FALSA,
    ) -> SessaoCriada:
        token = token or secrets.token_urlsafe(32)
        csrf = csrf or secrets.token_urlsafe(32)
        expira_em = agora + duracao
        self._sessoes[token] = (admin, csrf, expira_em)
        return SessaoCriada(token=token, csrf=csrf, expira_em=expira_em)

    def validar(self, token: str, agora: datetime) -> AdminAutenticado | None:
        sessao = self._sessoes.get(token)
        if sessao is None or agora >= sessao[2]:
            return None
        return sessao[0]

    def csrf_confere(self, token: str, csrf: str) -> bool:
        sessao = self._sessoes.get(token)
        return sessao is not None and hmac.compare_digest(sessao[1], csrf)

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
