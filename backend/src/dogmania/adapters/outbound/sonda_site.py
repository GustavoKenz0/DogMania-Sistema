"""Sonda HTTP do site para o monitor do worker (F15 · RNF-22 · ADR-010).

Confere, em ordem, os fluxos essenciais: página inicial, catálogo, um produto e o painel. Para
na primeira falha. O detalhe é curto e não traz o endereço consultado. O endereço vem só da
configuração (``DOGMANIA_URL_MONITORADA``), nunca de dado de usuário.
"""

from __future__ import annotations

import http.client
import json
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit
from uuid import UUID

from dogmania.application.ports.outbound.monitoramento import ResultadoSonda, SondaSitePort

_AGENTE = "dogmania-monitor/1"
_CORPO_MAXIMO = 2_000_000


class _Falha(Exception):
    pass


class _SemRedirecionar(urllib.request.HTTPRedirectHandler):
    """Redirecionamento vira falha: a sonda nunca segue para outro endereço."""

    def redirect_request(self, *_: object, **__: object) -> None:
        return None


class SondaSiteHttp(SondaSitePort):
    """``tempo_limite`` vale para cada espera da rede e para a resposta inteira."""

    def __init__(self, url_base: str, tempo_limite: float = 10.0) -> None:
        if urlsplit(url_base).scheme not in {"http", "https"}:
            raise ValueError("a sonda só aceita endereço http ou https")
        self._base = url_base.rstrip("/")
        self._tempo_limite = tempo_limite
        # Sem proxy do ambiente: a sonda fala direto com o site.
        self._abridor = urllib.request.build_opener(
            urllib.request.ProxyHandler({}), _SemRedirecionar()
        )

    def _corpo(self, resposta: http.client.HTTPResponse, fim: float) -> bytes:
        corpo = b""
        while len(corpo) < _CORPO_MAXIMO and (parte := resposta.read1(65536)):
            corpo += parte
            if time.monotonic() > fim:
                raise TimeoutError("resposta lenta demais")
        return corpo

    def _pedir(self, caminho: str, nome: str) -> tuple[str, bytes]:
        pedido = urllib.request.Request(  # noqa: S310 — esquema conferido no construtor
            self._base + caminho, headers={"User-Agent": _AGENTE}
        )
        try:
            fim = time.monotonic() + self._tempo_limite
            with self._abridor.open(pedido, timeout=self._tempo_limite) as resposta:
                return resposta.headers.get_content_type(), self._corpo(resposta, fim)
        except urllib.error.HTTPError as erro:
            raise _Falha(f"{nome} respondeu {erro.code}.") from erro
        except (OSError, ValueError, http.client.HTTPException) as erro:
            raise _Falha(f"{nome} não respondeu.") from erro

    def _html(self, caminho: str, nome: str) -> None:
        tipo, _ = self._pedir(caminho, nome)
        if tipo != "text/html":
            raise _Falha(f"{nome} respondeu algo inesperado.")

    def _json(self, caminho: str, nome: str) -> object:
        tipo, corpo = self._pedir(caminho, nome)
        try:
            if tipo != "application/json":
                raise ValueError(tipo)
            return json.loads(corpo)
        except ValueError as erro:
            raise _Falha(f"{nome} respondeu algo inesperado.") from erro

    def verificar(self) -> ResultadoSonda:
        try:
            self._html("/", "A página inicial")
            catalogo = self._json("/api/produtos?tamanho=1", "O catálogo")
            itens = catalogo.get("itens") if isinstance(catalogo, dict) else None
            if not isinstance(itens, list):
                raise _Falha("O catálogo respondeu algo inesperado.")
            primeiro = itens[0] if itens else None
            if primeiro is not None:
                try:
                    produto = UUID(str(primeiro["id"]))
                except (KeyError, TypeError, ValueError) as erro:
                    raise _Falha("O catálogo respondeu algo inesperado.") from erro
                self._json(f"/api/produtos/{produto}", "O produto")
            self._html("/dogmania-painel", "O painel")
        except _Falha as falha:
            return ResultadoSonda(False, str(falha))
        return ResultadoSonda(True)
