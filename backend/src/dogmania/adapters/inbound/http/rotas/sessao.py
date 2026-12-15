"""Sessão administrativa (F07 · Lote 1A). Login e recuperação não exigem sessão."""

from fastapi import APIRouter, Depends, status

from dogmania.adapters.inbound.http.dependencias import (
    EscritaAdmin,
    nao_implementado,
    require_admin,
)
from dogmania.adapters.inbound.http.esquemas import (
    Erro,
    LoginEntrada,
    RecuperacaoSenhaEntrada,
    RedefinicaoSenhaEntrada,
    SessaoAdmin,
)

rotas = APIRouter(prefix="/api/admin", tags=["admin-sessao"])


@rotas.post(
    "/sessao",
    response_model=SessaoAdmin,
    responses={
        401: {"model": Erro, "description": "Mensagem única (não revela a conta)"},
        429: {"model": Erro, "description": "Muitas tentativas"},
    },
    summary="Entrar: define o cookie HttpOnly dogmania_sessao (Lote 1A)",
)
def entrar(entrada: LoginEntrada) -> SessaoAdmin:
    raise nao_implementado("1A")


@rotas.get(
    "/sessao",
    response_model=SessaoAdmin,
    responses={401: {"model": Erro}},
    summary="Sessão atual e token CSRF (Lote 1A)",
)
def sessao_atual(_: object = Depends(require_admin)) -> SessaoAdmin:
    raise nao_implementado("1A")


@rotas.delete(
    "/sessao",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[EscritaAdmin],
    responses={401: {"model": Erro}},
    summary="Sair (Lote 1A)",
)
def sair() -> None:
    raise nao_implementado("1A")


@rotas.post(
    "/senha/recuperacao",
    status_code=status.HTTP_202_ACCEPTED,
    responses={429: {"model": Erro}},
    summary="Pedir link de recuperação; resposta igual exista ou não a conta (Lote 1A)",
)
def pedir_recuperacao(entrada: RecuperacaoSenhaEntrada) -> None:
    raise nao_implementado("1A")


@rotas.post(
    "/senha/redefinicao",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={400: {"model": Erro, "description": "Link inválido ou expirado"}},
    summary="Definir nova senha com o link de uso único (Lote 1A)",
)
def redefinir_senha(entrada: RedefinicaoSenhaEntrada) -> None:
    raise nao_implementado("1A")
