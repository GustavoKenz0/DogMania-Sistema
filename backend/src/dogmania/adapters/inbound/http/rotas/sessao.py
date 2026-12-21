"""Sessão administrativa (F07 · Lote 1A). Login e recuperação não exigem sessão."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response, status

from dogmania.adapters.inbound.http.dependencias import (
    CAMINHO_COOKIE,
    COOKIE_SESSAO,
    AdminDep,
    ContainerDep,
    EscritaAdmin,
    origem_da_requisicao,
    sessao_da_requisicao,
    token_da_requisicao,
)
from dogmania.adapters.inbound.http.esquemas import (
    Erro,
    LoginEntrada,
    RecuperacaoSenhaEntrada,
    RedefinicaoSenhaEntrada,
    SessaoAdmin,
)
from dogmania.application.ports.outbound.servicos import SessaoAtiva

rotas = APIRouter(prefix="/api/admin", tags=["admin-sessao"])

_RETRY_AFTER: dict[str, Any] = {
    "Retry-After": {
        "description": "Segundos até poder tentar de novo",
        "schema": {"type": "integer"},
    }
}
_INDISPONIVEL: dict[int | str, dict[str, Any]] = {
    503: {"model": Erro, "description": "Não foi possível confirmar o acesso (não é senha errada)"}
}
RESPOSTA_MUITAS_TENTATIVAS: dict[int | str, dict[str, Any]] = {
    429: {"model": Erro, "description": "Muitas tentativas", "headers": _RETRY_AFTER}
}


def _gravar_cookie(resposta: Response, token: str, seguro: bool) -> None:
    """HttpOnly e SameSite=Strict; sem Max-Age: a expiração real é a do servidor (RN-44)."""
    resposta.set_cookie(
        COOKIE_SESSAO,
        token,
        httponly=True,
        secure=seguro,
        samesite="strict",
        path=CAMINHO_COOKIE,
    )


@rotas.post(
    "/sessao",
    response_model=SessaoAdmin,
    responses={
        401: {"model": Erro, "description": "Mensagem única (não revela a conta)"},
        **RESPOSTA_MUITAS_TENTATIVAS,
        **_INDISPONIVEL,
    },
    summary="Entrar: define o cookie HttpOnly dogmania_sessao (Lote 1A)",
)
def entrar(
    entrada: LoginEntrada, requisicao: Request, resposta: Response, container: ContainerDep
) -> SessaoAdmin:
    iniciada = container.entrar.executar(
        entrada.email, entrada.senha, origem_da_requisicao(requisicao)
    )
    _gravar_cookie(resposta, iniciada.sessao.token, container.configuracoes.cookie_seguro)
    return SessaoAdmin(
        conta_id=iniciada.admin.conta_id,
        papel=iniciada.admin.papel,
        csrf_token=iniciada.sessao.csrf,
        expira_em=iniciada.sessao.expira_em,
    )


@rotas.get(
    "/sessao",
    response_model=SessaoAdmin,
    responses={401: {"model": Erro}, **_INDISPONIVEL},
    summary="Sessão atual e token CSRF (Lote 1A)",
)
def sessao_atual(
    _: AdminDep, sessao: Annotated[SessaoAtiva, Depends(sessao_da_requisicao)]
) -> SessaoAdmin:
    return SessaoAdmin(
        conta_id=sessao.admin.conta_id,
        papel=sessao.admin.papel,
        csrf_token=sessao.csrf,
        expira_em=sessao.expira_em,
    )


@rotas.delete(
    "/sessao",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[EscritaAdmin],
    responses={401: {"model": Erro}, **_INDISPONIVEL},
    summary="Sair (Lote 1A)",
)
def sair(requisicao: Request, container: ContainerDep) -> Response:
    token = token_da_requisicao(requisicao)
    if token:
        container.sessoes.encerrar(token)
    resposta = Response(status_code=status.HTTP_204_NO_CONTENT)
    resposta.delete_cookie(
        COOKIE_SESSAO,
        path=CAMINHO_COOKIE,
        httponly=True,
        secure=container.configuracoes.cookie_seguro,
        samesite="strict",
    )
    return resposta


@rotas.post(
    "/senha/recuperacao",
    status_code=status.HTTP_202_ACCEPTED,
    responses={**RESPOSTA_MUITAS_TENTATIVAS, **_INDISPONIVEL},
    summary="Pedir link de recuperação; resposta igual exista ou não a conta (Lote 1A)",
)
def pedir_recuperacao(
    entrada: RecuperacaoSenhaEntrada, requisicao: Request, container: ContainerDep
) -> None:
    container.pedir_recuperacao.executar(entrada.email, origem_da_requisicao(requisicao))


@rotas.post(
    "/senha/redefinicao",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        400: {"model": Erro, "description": "Link inválido ou expirado"},
        **_INDISPONIVEL,
    },
    summary="Definir nova senha com o link de uso único (Lote 1A)",
)
def redefinir_senha(entrada: RedefinicaoSenhaEntrada, container: ContainerDep) -> None:
    container.redefinir_senha.executar(entrada.token, entrada.nova_senha)
