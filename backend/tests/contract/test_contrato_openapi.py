"""Contrato OpenAPI v0 congelado (ADR-002). Mudou a API? Gere de novo e aprove com o tech-lead:

python -m dogmania.adapters.inbound.http.exportar_openapi
"""

import json
from pathlib import Path

from dogmania.adapters.inbound.http.app import criar_app
from dogmania.adapters.inbound.http.exportar_openapi import ARQUIVO_CONTRATO, gerar_contrato
from dogmania.bootstrap import montar_container_em_memoria
from dogmania.config.configuracoes import Configuracoes

ROTAS_ESPERADAS = {
    ("get", "/health/live"),
    ("get", "/health/ready"),
    ("get", "/api/loja"),
    ("get", "/api/categorias"),
    ("get", "/api/produtos"),
    ("get", "/api/produtos/{produto_id}"),
    ("get", "/api/produtos/{produto_id}/relacionados"),
    ("get", "/api/destaques"),
    ("post", "/api/admin/sessao"),
    ("get", "/api/admin/sessao"),
    ("delete", "/api/admin/sessao"),
    ("post", "/api/admin/senha/recuperacao"),
    ("post", "/api/admin/senha/redefinicao"),
    ("get", "/api/admin/produtos"),
    ("post", "/api/admin/produtos"),
    ("get", "/api/admin/produtos/{produto_id}"),
    ("put", "/api/admin/produtos/{produto_id}"),
    ("delete", "/api/admin/produtos/{produto_id}"),
    ("put", "/api/admin/produtos/{produto_id}/disponibilidade"),
    ("post", "/api/admin/imagens"),
    ("get", "/api/admin/categorias"),
    ("post", "/api/admin/categorias"),
    ("put", "/api/admin/categorias/{categoria_id}"),
    ("delete", "/api/admin/categorias/{categoria_id}"),
    ("post", "/api/admin/categorias/{categoria_id}/subcategorias"),
    ("put", "/api/admin/categorias/{categoria_id}/subcategorias/{subcategoria_id}"),
    ("delete", "/api/admin/categorias/{categoria_id}/subcategorias/{subcategoria_id}"),
    ("get", "/api/admin/auditoria"),
    ("get", "/api/admin/alertas"),
}


def _rotas(contrato: dict) -> set[tuple[str, str]]:  # type: ignore[type-arg]
    return {(m, p) for p, metodos in contrato["paths"].items() for m in metodos}


def test_todas_as_rotas_do_backlog_estao_no_contrato() -> None:
    assert _rotas(gerar_contrato()) == ROTAS_ESPERADAS


def test_contrato_gerado_igual_ao_congelado() -> None:
    congelado = json.loads(Path(ARQUIVO_CONTRATO).read_text(encoding="utf-8"))
    assert gerar_contrato() == congelado, (
        "A API mudou e docs/api/openapi-v0.json não. Mudança de contrato precisa de ADR."
    )


def test_limites_do_dominio_aparecem_no_contrato() -> None:
    esquemas = gerar_contrato()["components"]["schemas"]
    entrada = esquemas["ProdutoEntrada"]["properties"]
    assert entrada["descricao"]["maxLength"] == 5000
    assert entrada["nome"]["maxLength"] == 150
    assert entrada["selo"]["anyOf"][0]["maxLength"] == 30


def test_contrato_nao_depende_do_ambiente() -> None:
    app = criar_app(montar_container_em_memoria(Configuracoes(ambiente="teste")))
    assert _rotas(app.openapi()) == ROTAS_ESPERADAS
