"""F14 — GET /api/admin/auditoria (caixa preta · Lote 2C · RN-38 · ADR-009)."""

from __future__ import annotations

from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest

from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from tests.contract.conftest import Ambiente
from tests.fabricas import ADMIN, AGORA

ROTA = "/api/admin/auditoria"


@pytest.fixture
def admin(ambiente: Ambiente) -> Ambiente:
    ambiente.cliente.cookies.set("dogmania_sessao", ambiente.token)
    ambiente.cliente.headers["X-CSRF-Token"] = ambiente.csrf
    return ambiente


def semear(amb: Ambiente, horas_atras: int, **campos: Any) -> RegistroAuditoria:
    item = RegistroAuditoria.de(
        ADMIN,
        campos.get("acao", AcaoAuditoria.EDICAO),
        campos.get("tipo", TipoItemAuditoria.PRODUTO),
        campos.get("item_id", uuid4()),
        campos.get("nome", "Ração"),
        AGORA - timedelta(hours=horas_atras),
        antes={"preco": "10.00"},
        depois={"preco": "12.00"},
    )
    amb.banco.auditoria.append(item)
    return item


def test_sem_sessao(ambiente: Ambiente) -> None:
    assert ambiente.cliente.get(ROTA).status_code == 401


@pytest.mark.parametrize("metodo", ["post", "put", "patch", "delete"])
def test_nao_ha_escrita(admin: Ambiente, metodo: str) -> None:
    """RN-38: o painel não edita nem apaga registros."""
    assert getattr(admin.cliente, metodo)(ROTA).status_code == 405


def test_forma_do_contrato_sem_a_conta(admin: Ambiente) -> None:
    item = semear(admin, 1)
    resposta = admin.cliente.get(ROTA)
    assert resposta.status_code == 200, resposta.text
    corpo = resposta.json()
    assert (corpo["total"], corpo["pagina"], corpo["tamanho"], corpo["total_paginas"]) == (
        1,
        1,
        24,
        1,
    )
    [registro] = corpo["itens"]
    assert registro == {
        "id": str(item.id),
        "ocorrido_em": "2026-12-15T11:00:00Z",
        "conta_papel": "ADMIN",
        "acao": "edicao",
        "tipo_item": "produto",
        "item_id": str(item.item_id),
        "item_nome": "Ração",
        "antes": {"preco": "10.00"},
        "depois": {"preco": "12.00"},
    }


def test_filtros_como_a_tela_envia(admin: Ambiente) -> None:
    alvo = semear(admin, 30, acao=AcaoAuditoria.EDICAO, tipo=TipoItemAuditoria.CATEGORIA)
    semear(admin, 30, acao=AcaoAuditoria.CRIACAO, tipo=TipoItemAuditoria.CATEGORIA)
    semear(admin, 1, acao=AcaoAuditoria.EDICAO, tipo=TipoItemAuditoria.CATEGORIA)
    parametros = {
        "inicio": "2026-12-14T00:00:00-03:00",
        "fim": "2026-12-14T23:59:59.999-03:00",
        "acao": "edicao",
        "tipo_item": "categoria",
        "pagina": "1",
    }
    corpo = admin.cliente.get(ROTA, params=parametros).json()
    assert [i["id"] for i in corpo["itens"]] == [str(alvo.id)]
    por_item = admin.cliente.get(ROTA, params={"item_id": str(alvo.item_id)}).json()
    assert [i["id"] for i in por_item["itens"]] == [str(alvo.id)]


def test_paginacao(admin: Ambiente) -> None:
    for h in range(30):
        semear(admin, h)
    corpo = admin.cliente.get(ROTA, params={"pagina": 2}).json()
    assert (len(corpo["itens"]), corpo["total_paginas"]) == (6, 2)
    alem = admin.cliente.get(ROTA, params={"pagina": 5}).json()
    assert (alem["itens"], alem["total"]) == ([], 30)


def test_tamanho_maximo(admin: Ambiente) -> None:
    for h in range(61):
        semear(admin, h)
    corpo = admin.cliente.get(ROTA, params={"tamanho": 60}).json()
    assert (len(corpo["itens"]), corpo["tamanho"], corpo["total_paginas"]) == (60, 60, 2)


def test_registro_com_mais_de_14_dias_nao_aparece(admin: Ambiente) -> None:
    semear(admin, 14 * 24 + 1)
    assert admin.cliente.get(ROTA).json()["total"] == 0
    desde_60_dias = {"inicio": "2026-10-16T00:00:00-03:00"}
    assert admin.cliente.get(ROTA, params=desde_60_dias).json()["total"] == 0


def test_criacao_sem_antes(admin: Ambiente) -> None:
    item = RegistroAuditoria.de(
        ADMIN,
        AcaoAuditoria.CRIACAO,
        TipoItemAuditoria.CATEGORIA,
        uuid4(),
        "Aves",
        AGORA,
        depois={"nome": "Aves"},
    )
    admin.banco.auditoria.append(item)
    [registro] = admin.cliente.get(ROTA).json()["itens"]
    assert (registro["acao"], registro["antes"], registro["depois"]) == (
        "criacao",
        None,
        {"nome": "Aves"},
    )


@pytest.mark.parametrize(
    ("parametros", "campo"),
    [
        ({"inicio": "2026-12-14T00:00:00-03:00", "fim": "2026-12-13T00:00:00-03:00"}, "fim"),
        ({"inicio": "2026-12-14T00:00:00"}, "inicio"),
        ({"fim": "2026-12-14T23:59:59"}, "fim"),
        ({"acao": "apagar"}, "acao"),
        ({"tipo_item": "conta"}, "tipo_item"),
        ({"item_id": "xyz"}, "item_id"),
        ({"pagina": "0"}, "pagina"),
        ({"tamanho": "61"}, "tamanho"),
        ({"inicio": "ontem"}, "inicio"),
    ],
)
def test_filtro_invalido_responde_422_em_portugues(
    admin: Ambiente, parametros: dict[str, str], campo: str
) -> None:
    resposta = admin.cliente.get(ROTA, params=parametros)
    assert resposta.status_code == 422, resposta.text
    campos = {c["campo"]: c["mensagem"] for c in resposta.json()["campos"]}
    assert campo in campos
    assert not any(p in campos[campo] for p in ("Input", "should", "valid "))


def test_banco_fora_nao_parece_vazio(admin: Ambiente) -> None:
    admin.banco.indisponivel = True
    assert admin.cliente.get(ROTA).status_code == 503
