"""Cabeçalhos de segurança e id de requisição. O Caddy acrescenta HSTS e a CSP do site."""

from __future__ import annotations

import re
import uuid
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response

_CSP_API = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
_ID_VALIDO = re.compile(r"^[A-Za-z0-9\-]{8,64}$")
_CAMINHOS_DOCUMENTACAO = ("/api/docs", "/api/openapi.json")
# RN-19: Sem estoque some do site na hora; nada do catálogo fica guardado em cache (Lote 1B).
_CAMINHOS_SEM_CACHE = ("/api/admin", "/api/produtos", "/api/destaques")


def registrar_cabecalhos(app: FastAPI) -> None:
    @app.middleware("http")
    async def _cabecalhos(
        requisicao: Request, proximo: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        recebido = requisicao.headers.get("x-request-id", "")
        request_id = recebido if _ID_VALIDO.fullmatch(recebido) else uuid.uuid4().hex
        requisicao.state.request_id = request_id
        resposta = await proximo(requisicao)
        caminho = requisicao.url.path
        resposta.headers["X-Request-ID"] = request_id
        resposta.headers["X-Content-Type-Options"] = "nosniff"
        resposta.headers["X-Frame-Options"] = "DENY"
        resposta.headers["Referrer-Policy"] = "no-referrer"
        resposta.headers["Cross-Origin-Resource-Policy"] = "same-origin"
        if not caminho.startswith(_CAMINHOS_DOCUMENTACAO):
            resposta.headers["Content-Security-Policy"] = _CSP_API
        if caminho.startswith(_CAMINHOS_SEM_CACHE):
            resposta.headers["Cache-Control"] = "no-store"
        return resposta
