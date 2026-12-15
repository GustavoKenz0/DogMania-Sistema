"""Tradução de exceções em respostas ``Erro``. Nada interno chega ao cliente (STRIDE: I)."""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from dogmania.adapters.inbound.http.esquemas import Erro, ErroCampo
from dogmania.domain.erros import ItemNaoEncontrado, RegraVioladaError, ValorInvalido

log = logging.getLogger("dogmania.http")

_CODIGOS_HTTP = {
    status.HTTP_401_UNAUTHORIZED: "nao_autenticado",
    status.HTTP_403_FORBIDDEN: "proibido",
    status.HTTP_404_NOT_FOUND: "nao_encontrado",
    status.HTTP_405_METHOD_NOT_ALLOWED: "metodo_nao_permitido",
    status.HTTP_501_NOT_IMPLEMENTED: "nao_implementado",
}


class ErroHttp(Exception):
    """Erro de borda com código estável para a tela."""

    def __init__(self, status_code: int, codigo: str, mensagem: str) -> None:
        super().__init__(mensagem)
        self.status_code = status_code
        self.erro = Erro(codigo=codigo, mensagem=mensagem)


def _resposta(status_code: int, erro: Erro) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=erro.model_dump(mode="json"))


def _campo(local: tuple[object, ...]) -> str:
    partes = [str(p) for p in local if p not in ("body", "query", "path", "header", "cookie")]
    return ".".join(partes) or "corpo"


def registrar_tratadores(app: FastAPI) -> None:
    @app.exception_handler(ErroHttp)
    async def _erro_http(_: Request, erro: ErroHttp) -> JSONResponse:
        return _resposta(erro.status_code, erro.erro)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, erro: StarletteHTTPException) -> JSONResponse:
        codigo = _CODIGOS_HTTP.get(erro.status_code, "erro_http")
        mensagem = erro.detail if isinstance(erro.detail, str) else "Requisição recusada."
        return _resposta(erro.status_code, Erro(codigo=codigo, mensagem=mensagem))

    @app.exception_handler(RequestValidationError)
    async def _validacao(_: Request, erro: RequestValidationError) -> JSONResponse:
        campos = [
            ErroCampo(campo=_campo(tuple(e.get("loc", ()))), mensagem=str(e.get("msg", "")))
            for e in erro.errors()
        ]
        return _resposta(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            Erro(codigo="dados_invalidos", mensagem="Confira os campos destacados.", campos=campos),
        )

    @app.exception_handler(ValorInvalido)
    async def _valor(_: Request, erro: ValorInvalido) -> JSONResponse:
        return _resposta(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            Erro(
                codigo="dados_invalidos",
                mensagem="Confira os campos destacados.",
                campos=[ErroCampo(campo=erro.campo, mensagem=erro.mensagem)],
            ),
        )

    @app.exception_handler(RegraVioladaError)
    async def _regra(_: Request, erro: RegraVioladaError) -> JSONResponse:
        return _resposta(status.HTTP_409_CONFLICT, Erro(codigo=erro.codigo, mensagem=erro.mensagem))

    @app.exception_handler(ItemNaoEncontrado)
    async def _nao_encontrado(_: Request, erro: ItemNaoEncontrado) -> JSONResponse:
        return _resposta(
            status.HTTP_404_NOT_FOUND,
            Erro(codigo="nao_encontrado", mensagem=f"{erro.tipo.capitalize()} não encontrado."),
        )

    @app.exception_handler(Exception)
    async def _inesperado(requisicao: Request, erro: Exception) -> JSONResponse:
        log.error(
            "erro inesperado em %s %s (request_id=%s)",
            requisicao.method,
            requisicao.url.path,
            getattr(requisicao.state, "request_id", "-"),
            exc_info=erro,
        )
        return _resposta(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            Erro(codigo="erro_interno", mensagem="Algo deu errado. Tente novamente."),
        )
