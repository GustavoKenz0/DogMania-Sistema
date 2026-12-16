"""F03 — rotas de categorias e subcategorias (caixa preta pela API · Lote 1C · ADR-005)."""

from __future__ import annotations

from typing import Any
from uuid import uuid4

import pytest

from dogmania.domain.auditoria import AcaoAuditoria
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from tests.contract.conftest import Ambiente
from tests.fabricas import ADMIN, produto

COOKIE = "dogmania_sessao"
CAES = id_categoria_inicial("Cães")
RACOES = id_categoria_inicial("Rações")
HIGIENE = id_categoria_inicial("Higiene")
RACAO_CAES = str(id_subcategoria_inicial("Cães", "Ração"))
PARA_CAES = str(id_subcategoria_inicial("Rações", "Ração para cães"))
SHAMPOOS = str(id_subcategoria_inicial("Higiene", "Shampoos e Condicionadores"))
BELEZA_CAES = str(id_subcategoria_inicial("Cães", "Beleza e Limpeza"))
BELEZA_GATOS = str(id_subcategoria_inicial("Gatos", "Beleza e Limpeza"))


@pytest.fixture
def admin(ambiente: Ambiente) -> Ambiente:
    ambiente.cliente.cookies.set(COOKIE, ambiente.token)
    ambiente.cliente.headers["X-CSRF-Token"] = ambiente.csrf
    return ambiente


def _sub(categorias: list[dict[str, Any]], sub_id: str) -> dict[str, Any]:
    return next(s for c in categorias for s in c["subcategorias"] if s["id"] == sub_id)


class TestPublico:
    def test_lista_taxonomia_sem_sessao(self, ambiente: Ambiente) -> None:
        resposta = ambiente.cliente.get("/api/categorias")
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert [c["nome"] for c in corpo] == [
            "Cães",
            "Gatos",
            "Pássaros",
            "Peixes",
            "Outros Pets",
            "Rações",
            "Higiene",
            "Brinquedos",
        ]
        assert sum(len(c["subcategorias"]) for c in corpo) == 73
        assert _sub(corpo, RACAO_CAES)["ligadas_ids"] == [PARA_CAES]
        assert _sub(corpo, PARA_CAES)["ligadas_ids"] == [RACAO_CAES]
        assert set(_sub(corpo, SHAMPOOS)) == {"id", "nome", "ligadas_ids"}

    def test_mudanca_confirmada_aparece_no_publico(self, admin: Ambiente) -> None:
        admin.cliente.put(f"/api/admin/categorias/{CAES}", json={"nome": "Cachorros"})
        assert admin.cliente.get("/api/categorias").json()[0]["nome"] == "Cachorros"

    def test_banco_fora_responde_503(self, ambiente: Ambiente) -> None:
        ambiente.banco.indisponivel = True
        resposta = ambiente.cliente.get("/api/categorias")
        assert resposta.status_code == 503
        assert resposta.json()["codigo"] == "servico_indisponivel"


class TestAutorizacao:
    @pytest.mark.parametrize(
        ("metodo", "caminho"),
        [
            ("get", "/api/admin/categorias"),
            ("post", "/api/admin/categorias"),
            ("put", f"/api/admin/categorias/{CAES}"),
            ("delete", f"/api/admin/categorias/{CAES}"),
            ("post", f"/api/admin/categorias/{CAES}/subcategorias"),
            ("put", f"/api/admin/categorias/{CAES}/subcategorias/{RACAO_CAES}"),
            ("delete", f"/api/admin/categorias/{CAES}/subcategorias/{RACAO_CAES}"),
        ],
    )
    def test_sem_sessao_401(self, ambiente: Ambiente, metodo: str, caminho: str) -> None:
        resposta = ambiente.cliente.request(metodo, caminho, json={"nome": "X1"})
        assert resposta.status_code == 401
        assert ambiente.banco.auditoria == []

    @pytest.mark.parametrize(
        ("metodo", "caminho"),
        [
            ("post", "/api/admin/categorias"),
            ("put", f"/api/admin/categorias/{CAES}"),
            ("delete", f"/api/admin/categorias/{RACOES}"),
            ("post", f"/api/admin/categorias/{CAES}/subcategorias"),
            ("put", f"/api/admin/categorias/{CAES}/subcategorias/{RACAO_CAES}"),
            ("delete", f"/api/admin/categorias/{CAES}/subcategorias/{RACAO_CAES}"),
        ],
    )
    def test_escrita_sem_csrf_403(self, ambiente: Ambiente, metodo: str, caminho: str) -> None:
        ambiente.cliente.cookies.set(COOKIE, ambiente.token)
        resposta = ambiente.cliente.request(metodo, caminho, json={"nome": "Nome Novo"})
        assert resposta.status_code == 403
        assert ambiente.banco.auditoria == []
        assert len(ambiente.banco.categorias) == 8


class TestCategoriasAdmin:
    def test_lista_com_contagens(self, admin: Ambiente) -> None:
        caes = admin.banco.categorias[CAES]
        admin.banco.semear_produtos(produto(caes, subcategoria_id=caes.subcategorias[0].id))
        corpo = admin.cliente.get("/api/admin/categorias").json()
        assert corpo[0]["quantidade_produtos"] == 1
        assert corpo[0]["ordem"] == 1
        assert _sub(corpo, RACAO_CAES)["quantidade_produtos"] == 1
        assert _sub(corpo, RACAO_CAES)["ligadas_ids"] == [PARA_CAES]

    def test_criar_201_e_auditar_com_a_conta(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post("/api/admin/categorias", json={"nome": "Répteis"})
        assert resposta.status_code == 201
        corpo = resposta.json()
        assert corpo["nome"] == "Répteis"
        assert corpo["ordem"] == 9
        assert corpo["quantidade_produtos"] == 0
        assert corpo["subcategorias"] == []
        (registro,) = admin.banco.auditoria
        assert registro.conta_id == ADMIN.conta_id
        assert registro.acao is AcaoAuditoria.CRIACAO

    @pytest.mark.parametrize("nome", ["Todos", "", " ", "a"])
    def test_criar_nome_invalido_422_com_campo(self, admin: Ambiente, nome: str) -> None:
        resposta = admin.cliente.post("/api/admin/categorias", json={"nome": nome})
        assert resposta.status_code == 422
        assert resposta.json()["campos"][0]["campo"] == "nome"

    def test_criar_nome_longo_422(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post("/api/admin/categorias", json={"nome": "a" * 81})
        assert resposta.status_code == 422

    def test_criar_repetido_409(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post("/api/admin/categorias", json={"nome": "GATOS"})
        assert resposta.status_code == 409
        assert resposta.json()["codigo"] == "categoria_duplicada"

    def test_campo_extra_recusado(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post("/api/admin/categorias", json={"nome": "Aves", "ordem": 1})
        assert resposta.status_code == 422

    def test_renomear(self, admin: Ambiente) -> None:
        resposta = admin.cliente.put(f"/api/admin/categorias/{CAES}", json={"nome": "Cachorros"})
        assert resposta.status_code == 200
        assert resposta.json()["nome"] == "Cachorros"
        assert len(resposta.json()["subcategorias"]) == 13

    def test_renomear_inexistente_404(self, admin: Ambiente) -> None:
        resposta = admin.cliente.put(f"/api/admin/categorias/{uuid4()}", json={"nome": "Nova"})
        assert resposta.status_code == 404
        assert resposta.json()["codigo"] == "nao_encontrado"

    def test_id_malformado_422(self, admin: Ambiente) -> None:
        assert admin.cliente.put("/api/admin/categorias/1", json={"nome": "X2"}).status_code == 422

    def test_excluir_com_produtos_409_informa_quantos(self, admin: Ambiente) -> None:
        caes = admin.banco.categorias[CAES]
        admin.banco.semear_produtos(produto(caes), produto(caes, nome="Outro"))
        resposta = admin.cliente.delete(f"/api/admin/categorias/{CAES}")
        assert resposta.status_code == 409
        assert resposta.json()["codigo"] == "categoria_com_produtos"
        assert "2 produtos vinculados" in resposta.json()["mensagem"]

    def test_excluir_sem_produtos_204(self, admin: Ambiente) -> None:
        resposta = admin.cliente.delete(f"/api/admin/categorias/{RACOES}")
        assert resposta.status_code == 204
        assert resposta.content == b""
        publico = admin.cliente.get("/api/categorias").json()
        assert "Rações" not in [c["nome"] for c in publico]
        assert _sub(publico, RACAO_CAES)["ligadas_ids"] == []


class TestSubcategoriasAdmin:
    def test_criar_com_ligacoes(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post(
            f"/api/admin/categorias/{HIGIENE}/subcategorias",
            json={"nome": "Perfumes", "ligadas_ids": [BELEZA_GATOS, BELEZA_CAES]},
        )
        assert resposta.status_code == 201
        corpo = resposta.json()
        assert corpo["ligadas_ids"] == [BELEZA_CAES, BELEZA_GATOS]
        assert corpo["quantidade_produtos"] == 0
        publico = admin.cliente.get("/api/categorias").json()
        assert _sub(publico, BELEZA_CAES)["ligadas_ids"] == [corpo["id"]]

    def test_criar_sem_ligadas_ids(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post(
            f"/api/admin/categorias/{CAES}/subcategorias", json={"nome": "Mochilas"}
        )
        assert resposta.status_code == 201
        assert resposta.json()["ligadas_ids"] == []

    def test_mais_de_50_ligacoes_422(self, admin: Ambiente) -> None:
        ids = [str(uuid4()) for _ in range(51)]
        resposta = admin.cliente.post(
            f"/api/admin/categorias/{CAES}/subcategorias",
            json={"nome": "Muitas", "ligadas_ids": ids},
        )
        assert resposta.status_code == 422
        assert resposta.json()["campos"][0]["campo"] == "ligadas_ids"

    def test_ligada_inexistente_422(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post(
            f"/api/admin/categorias/{CAES}/subcategorias",
            json={"nome": "Nova", "ligadas_ids": [str(uuid4())]},
        )
        assert resposta.status_code == 422
        assert resposta.json()["campos"][0]["campo"] == "ligadas_ids"

    def test_autoligacao_422(self, admin: Ambiente) -> None:
        resposta = admin.cliente.put(
            f"/api/admin/categorias/{CAES}/subcategorias/{RACAO_CAES}",
            json={"nome": "Ração", "ligadas_ids": [RACAO_CAES]},
        )
        assert resposta.status_code == 422

    def test_criar_em_categoria_inexistente_404(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post(
            f"/api/admin/categorias/{uuid4()}/subcategorias", json={"nome": "Nova"}
        )
        assert resposta.status_code == 404

    def test_criar_repetida_409(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post(
            f"/api/admin/categorias/{CAES}/subcategorias", json={"nome": "FARMÁCIA"}
        )
        assert resposta.status_code == 409

    def test_editar_substitui_ligacoes(self, admin: Ambiente) -> None:
        resposta = admin.cliente.put(
            f"/api/admin/categorias/{HIGIENE}/subcategorias/{SHAMPOOS}",
            json={"nome": "Shampoos", "ligadas_ids": [BELEZA_CAES, BELEZA_GATOS]},
        )
        assert resposta.status_code == 200
        assert resposta.json()["nome"] == "Shampoos"
        assert resposta.json()["ligadas_ids"] == [BELEZA_CAES, BELEZA_GATOS]
        resposta = admin.cliente.put(
            f"/api/admin/categorias/{HIGIENE}/subcategorias/{SHAMPOOS}",
            json={"nome": "Shampoos", "ligadas_ids": [BELEZA_GATOS]},
        )
        assert resposta.json()["ligadas_ids"] == [BELEZA_GATOS]
        publico = admin.cliente.get("/api/categorias").json()
        assert _sub(publico, BELEZA_CAES)["ligadas_ids"] == []

    def test_editar_sub_de_outra_categoria_404(self, admin: Ambiente) -> None:
        resposta = admin.cliente.put(
            f"/api/admin/categorias/{RACOES}/subcategorias/{RACAO_CAES}",
            json={"nome": "Invasão"},
        )
        assert resposta.status_code == 404
        assert admin.banco.auditoria == []

    def test_excluir_com_produtos_409(self, admin: Ambiente) -> None:
        caes = admin.banco.categorias[CAES]
        admin.banco.semear_produtos(produto(caes, subcategoria_id=caes.subcategorias[0].id))
        resposta = admin.cliente.delete(f"/api/admin/categorias/{CAES}/subcategorias/{RACAO_CAES}")
        assert resposta.status_code == 409
        assert resposta.json()["codigo"] == "subcategoria_com_produtos"
        assert "1 produto vinculado" in resposta.json()["mensagem"]

    def test_excluir_204_desfaz_ligacoes(self, admin: Ambiente) -> None:
        resposta = admin.cliente.delete(f"/api/admin/categorias/{RACOES}/subcategorias/{PARA_CAES}")
        assert resposta.status_code == 204
        publico = admin.cliente.get("/api/categorias").json()
        assert _sub(publico, RACAO_CAES)["ligadas_ids"] == []

    def test_excluir_inexistente_404(self, admin: Ambiente) -> None:
        resposta = admin.cliente.delete(f"/api/admin/categorias/{CAES}/subcategorias/{uuid4()}")
        assert resposta.status_code == 404

    def test_falha_ao_gravar_503_sem_mudar_nada(self, admin: Ambiente) -> None:
        admin.banco.falhar_proximo_commit = True
        resposta = admin.cliente.post("/api/admin/categorias", json={"nome": "Répteis"})
        assert resposta.status_code == 503
        assert len(admin.banco.categorias) == 8
        assert admin.banco.auditoria == []
