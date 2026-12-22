"""Dependências FastAPI: container, ``require_admin`` (RN-39) e CSRF das escritas."""

from __future__ import annotations

import logging
from ipaddress import ip_address
from typing import Annotated

from fastapi import Depends, Header, Request, status

from dogmania.adapters.inbound.http.erros import MENSAGEM_INDISPONIVEL, ErroHttp
from dogmania.application.ports.outbound.servicos import SessaoAtiva
from dogmania.bootstrap import Container
from dogmania.domain.conta import AdminAutenticado

log = logging.getLogger(__name__)

COOKIE_SESSAO = "dogmania_sessao"
CAMINHO_COOKIE = "/api/admin"
CABECALHO_CSRF = "X-CSRF-Token"


def obter_container(requisicao: Request) -> Container:
    container: Container = requisicao.app.state.container
    return container


ContainerDep = Annotated[Container, Depends(obter_container)]


def _token_da_sessao(requisicao: Request) -> str | None:
    return requisicao.cookies.get(COOKIE_SESSAO)


def require_admin(requisicao: Request, container: ContainerDep) -> AdminAutenticado:
    """Confere a sessão no servidor a cada requisição (RN-39, RN-44, ADR-003 2.1).

    Sessão ausente, vencida, encerrada ou de conta inativa → 401. Falha ao consultar → 503,
    para que um problema de infraestrutura não pareça sessão inválida nem senha errada."""
    token = _token_da_sessao(requisicao)
    sessao: SessaoAtiva | None = None
    if token:
        try:
            sessao = container.sessoes.obter(token, container.relogio.agora())
        except Exception as erro:
            log.warning("require_admin: falha ao validar a sessão", exc_info=True)
            raise ErroHttp(
                status.HTTP_503_SERVICE_UNAVAILABLE, "servico_indisponivel", MENSAGEM_INDISPONIVEL
            ) from erro
    if sessao is None:
        raise ErroHttp(
            status.HTTP_401_UNAUTHORIZED, "nao_autenticado", "Entre com sua conta para continuar."
        )
    requisicao.state.sessao_admin = sessao
    return sessao.admin


def sessao_da_requisicao(requisicao: Request) -> SessaoAtiva:
    """A sessão já conferida por ``require_admin`` nesta requisição."""
    sessao: SessaoAtiva = requisicao.state.sessao_admin
    return sessao


def token_da_requisicao(requisicao: Request) -> str | None:
    return _token_da_sessao(requisicao)


def origem_da_requisicao(requisicao: Request) -> str:
    """IP de quem chama, usado no limite de tentativas (RF-COM-03).

    Atrás do Caddy, o Uvicorn já aplica o X-Forwarded-For. Na Vercel não há Uvicorn: o IP vem
    no cabeçalho de ``DOGMANIA_CABECALHO_IP`` (ADR-012). Sem IP válido ali, todos os pedidos
    dividem a origem da conexão: o limite fica mais severo, nunca mais frouxo."""
    cabecalho = obter_container(requisicao).configuracoes.cabecalho_ip
    if cabecalho:
        try:
            return str(ip_address(requisicao.headers.get(cabecalho, "").strip()))
        except ValueError:
            log.warning("IP ausente ou inválido no cabeçalho %s", cabecalho)
    return requisicao.client.host if requisicao.client else "desconhecida"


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
