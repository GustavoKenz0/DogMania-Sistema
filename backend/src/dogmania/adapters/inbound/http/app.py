"""Fábrica da aplicação FastAPI (adaptador de entrada HTTP)."""

from __future__ import annotations

from fastapi import FastAPI

from dogmania.adapters.inbound.http.erros import registrar_tratadores
from dogmania.adapters.inbound.http.rotas import admin, publico, saude, sessao
from dogmania.adapters.inbound.http.seguranca import registrar_cabecalhos
from dogmania.bootstrap import Container

VERSAO_CONTRATO = "0.1.0"

DESCRICAO = """
API do catálogo Dogmania. Contrato **v0 congelado** no Lote 0 (ADR-002): mudanças só por PR
aprovado pelo tech-lead. Rotas que respondem `501 nao_implementado` serão entregues pelo lote
indicado no resumo de cada uma.

- Preços trafegam como texto decimal (`"199.90"`), nunca como número de ponto flutuante.
- Rotas `/api/admin/*` exigem o cookie `dogmania_sessao`; escritas também o cabeçalho
  `X-CSRF-Token` devolvido por `GET /api/admin/sessao`.
- Erros seguem sempre o esquema `Erro` (`codigo`, `mensagem`, `campos`).
"""


def criar_app(container: Container) -> FastAPI:
    documentacao = not container.configuracoes.em_producao
    app = FastAPI(
        title="Dogmania API",
        version=VERSAO_CONTRATO,
        description=DESCRICAO,
        openapi_url="/api/openapi.json" if documentacao else None,
        docs_url="/api/docs" if documentacao else None,
        redoc_url=None,
    )
    app.state.container = container
    registrar_tratadores(app)
    registrar_cabecalhos(app)
    for modulo in (saude, publico, sessao, admin):
        app.include_router(modulo.rotas)
    return app
