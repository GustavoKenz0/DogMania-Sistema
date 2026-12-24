"""Tradução de exceções em respostas ``Erro``. Nada interno chega ao cliente (STRIDE: I)."""

from __future__ import annotations

import logging
import math
from collections.abc import Iterable, Mapping
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from dogmania.adapters.inbound.http.esquemas import Erro, ErroCampo
from dogmania.adapters.inbound.http.mensagens import mensagem_de
from dogmania.application.erros import (
    ArquivoGrande,
    CatalogoIndisponivel,
    CredenciaisInvalidas,
    LinkInvalido,
    MuitasTentativas,
    ServicoIndisponivel,
    TetoMensalDeFotos,
)
from dogmania.domain.erros import (
    DadosInvalidos,
    ItemNaoEncontrado,
    RegraVioladaError,
    ValorInvalido,
)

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

    def __init__(
        self,
        status_code: int,
        codigo: str,
        mensagem: str,
        cabecalhos: dict[str, str] | None = None,
    ) -> None:
        super().__init__(mensagem)
        self.status_code = status_code
        self.erro = Erro(codigo=codigo, mensagem=mensagem)
        self.cabecalhos = cabecalhos


def _resposta(
    status_code: int, erro: Erro, cabecalhos: dict[str, str] | None = None
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code, content=erro.model_dump(mode="json"), headers=cabecalhos
    )


# Mensagens do acesso (F07). A de credenciais é a mesma para todos os motivos (ADR-003 2.2).
MENSAGEM_CREDENCIAIS = "E-mail ou senha incorretos, ou conta sem acesso ao painel."
MENSAGEM_INDISPONIVEL = "Não foi possível confirmar o acesso agora. Tente novamente em instantes."
# Catálogo público (F04, F05): a falha não pode parecer catálogo vazio (RF-CLI-09).
MENSAGEM_CATALOGO_INDISPONIVEL = (
    "Não foi possível consultar o catálogo agora. Tente novamente em instantes."
)


def _campo(erro: Mapping[str, Any]) -> str:
    if erro.get("type") == "json_invalid":  # aqui ``loc`` traz a posição no texto, não um campo
        return "corpo"
    fora = ("body", "query", "path", "header", "cookie")
    partes = [str(p) for p in erro.get("loc", ()) if p not in fora]
    return ".".join(partes) or "corpo"


def _dados_invalidos(erros: Iterable[ValorInvalido]) -> JSONResponse:
    return _resposta(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        Erro(
            codigo="dados_invalidos",
            mensagem="Confira os campos destacados.",
            campos=[ErroCampo(campo=e.campo, mensagem=e.mensagem) for e in erros],
        ),
    )


def registrar_tratadores(app: FastAPI) -> None:
    @app.exception_handler(ErroHttp)
    async def _erro_http(_: Request, erro: ErroHttp) -> JSONResponse:
        return _resposta(erro.status_code, erro.erro, erro.cabecalhos)

    @app.exception_handler(CredenciaisInvalidas)
    async def _credenciais(_: Request, __: CredenciaisInvalidas) -> JSONResponse:
        return _resposta(
            status.HTTP_401_UNAUTHORIZED,
            Erro(codigo="credenciais_invalidas", mensagem=MENSAGEM_CREDENCIAIS),
        )

    @app.exception_handler(MuitasTentativas)
    async def _tentativas(_: Request, erro: MuitasTentativas) -> JSONResponse:
        segundos = max(1, math.ceil(erro.espera.total_seconds()))
        mensagem = "Muitas tentativas. Aguarde alguns minutos e tente de novo."
        if isinstance(erro, TetoMensalDeFotos):
            dias = math.ceil(segundos / 86_400)
            prazo = "1 dia" if dias == 1 else f"{dias} dias"
            mensagem = f"Limite de fotos do mês atingido. Libera em {prazo}."
        return _resposta(
            status.HTTP_429_TOO_MANY_REQUESTS,
            Erro(
                codigo="muitas_tentativas",
                mensagem=mensagem,
            ),
            {"Retry-After": str(segundos)},
        )

    @app.exception_handler(LinkInvalido)
    async def _link(_: Request, __: LinkInvalido) -> JSONResponse:
        return _resposta(
            status.HTTP_400_BAD_REQUEST,
            Erro(
                codigo="link_invalido",
                mensagem="Este link é inválido, já foi usado ou venceu. Peça um novo.",
            ),
        )

    @app.exception_handler(CatalogoIndisponivel)
    async def _catalogo_indisponivel(_: Request, __: CatalogoIndisponivel) -> JSONResponse:
        return _resposta(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            Erro(codigo="servico_indisponivel", mensagem=MENSAGEM_CATALOGO_INDISPONIVEL),
        )

    @app.exception_handler(ServicoIndisponivel)
    async def _indisponivel(_: Request, __: ServicoIndisponivel) -> JSONResponse:
        return _resposta(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            Erro(codigo="servico_indisponivel", mensagem=MENSAGEM_INDISPONIVEL),
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, erro: StarletteHTTPException) -> JSONResponse:
        codigo = _CODIGOS_HTTP.get(erro.status_code, "erro_http")
        mensagem = erro.detail if isinstance(erro.detail, str) else "Requisição recusada."
        return _resposta(erro.status_code, Erro(codigo=codigo, mensagem=mensagem))

    @app.exception_handler(RequestValidationError)
    async def _validacao(_: Request, erro: RequestValidationError) -> JSONResponse:
        campos = [
            ErroCampo(campo=campo, mensagem=mensagem_de(e, campo))
            for e in erro.errors()
            for campo in [_campo(e)]
        ]
        return _resposta(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            Erro(codigo="dados_invalidos", mensagem="Confira os campos destacados.", campos=campos),
        )

    @app.exception_handler(ValorInvalido)
    async def _valor(_: Request, erro: ValorInvalido) -> JSONResponse:
        return _dados_invalidos([erro])

    @app.exception_handler(DadosInvalidos)
    async def _varios_valores(_: Request, erro: DadosInvalidos) -> JSONResponse:
        return _dados_invalidos(erro.erros)

    @app.exception_handler(ArquivoGrande)
    async def _arquivo_grande(_: Request, __: ArquivoGrande) -> JSONResponse:
        return _resposta(
            status.HTTP_413_CONTENT_TOO_LARGE,
            Erro(
                codigo="arquivo_grande",
                mensagem="O arquivo passa de 5 MB. Escolha uma imagem menor.",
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
