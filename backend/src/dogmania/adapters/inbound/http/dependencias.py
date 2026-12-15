"""Dependências FastAPI: container, ``require_admin`` (RN-39) e CSRF das escritas."""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends, Header, Request, status

from dogmania.adapters.inbound.http.erros import ErroHttp
from dogmania.bootstrap import Container
from dogmania.domain.conta import AdminAutenticado

COOKIE_SESSAO = "dogmania_sessao"
CABECALHO_CSRF = "X-CSRF-Token"


def obter_container(requisicao: Request) -> Container:
    container: Container = requisicao.app.state.container
    return container


ContainerDep = Annotated[Container, Depends(obter_container)]


def _token_da_sessao(requisicao: Request) -> str | None:
    return requisicao.cookies.get(COOKIE_SESSAO)


def require_admin(requisicao: Request, container: ContainerDep) -> AdminAutenticado:
    """Confere a sessão no servidor a cada requisição. Até o Lote 1A, o adaptador é o falso
    do bootstrap (nega tudo, exceto o token de desenvolvimento fora de produção)."""
    token = _token_da_sessao(requisicao)
    admin = container.sessoes.validar(token, container.relogio.agora()) if token else None
    if admin is None:
        raise ErroHttp(
            status.HTTP_401_UNAUTHORIZED, "nao_autenticado", "Entre com sua conta para continuar."
        )
    return admin


AdminDep = Annotated[AdminAutenticado, Depends(require_admin)]


def exigir_csrf(
    requisicao: Request,
    container: ContainerDep,
    _admin: AdminDep,
    x_csrf_token: Annotated[str | None, Header(alias=CABECALHO_CSRF)] = None,
) -> None:
    token = _token_da_sessao(requisicao)
    if not token or not x_csrf_token or not container.sessoes.csrf_confere(token, x_csrf_token):
        raise ErroHttp(
            status.HTTP_403_FORBIDDEN, "csrf_invalido", "Recarregue a página e tente de novo."
        )


EscritaAdmin = Depends(exigir_csrf)


def nao_implementado(lote: str) -> ErroHttp:
    """Rotas do contrato v0 cuja implementação é de outro lote."""
    return ErroHttp(
        status.HTTP_501_NOT_IMPLEMENTED, "nao_implementado", f"Disponível a partir do Lote {lote}."
    )
