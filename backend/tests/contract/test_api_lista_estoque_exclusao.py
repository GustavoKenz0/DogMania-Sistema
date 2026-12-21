"""F08, F11 e F12 — lista do painel, disponibilidade e exclusão (caixa preta · Lote 2A · T-06)."""

from __future__ import annotations

import json
from datetime import timedelta
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import pytest

from dogmania.domain.auditoria import AcaoAuditoria
from dogmania.domain.taxonomia_inicial import id_categoria_inicial
from dogmania.domain.valores import Disponibilidade, Selo
from tests.contract.conftest import Ambiente
from tests.fabricas import AGORA, produto

PRODUTOS = "/api/admin/produtos"
CONTRATO = json.loads(
    (Path(__file__).parents[3] / "docs" / "api" / "openapi-v0.json").read_text(encoding="utf-8")
)
CAES = id_categoria_inicial("Cães")
SEM_ESTOQUE = Disponibilidade.SEM_ESTOQUE


@pytest.fixture
def admin(ambiente: Ambiente) -> Ambiente:
    ambiente.cliente.cookies.set("dogmania_sessao", ambiente.token)
    ambiente.cliente.headers["X-CSRF-Token"] = ambiente.csrf
    return ambiente


def semear(
    amb: Ambiente,
    nome: str,
    categoria: str = "Cães",
    horas: int = 0,
    disponibilidade: Disponibilidade = Disponibilidade.A_VENDA,
    selo: str | None = None,
) -> UUID:
    item = produto(
        amb.banco.categorias[id_categoria_inicial(categoria)],
        nome=nome,
        agora=AGORA + timedelta(hours=horas),
        disponibilidade=disponibilidade,
    )
    item.selo = Selo.opcional(selo)
    amb.banco.semear_produtos(item)
    return item.id


def listar(amb: Ambiente, **params: Any) -> Any:
    resposta = amb.cliente.get(PRODUTOS, params=params)
    assert resposta.status_code == 200, resposta.text
    return resposta.json()


def trocar(amb: Ambiente, produto_id: object, disponibilidade: str) -> Any:
    return amb.cliente.put(
        f"{PRODUTOS}/{produto_id}/disponibilidade", json={"disponibilidade": disponibilidade}
    )


class TestAcesso:
    @pytest.mark.parametrize(
        ("metodo", "caminho", "corpo"),
        [
            ("get", PRODUTOS, None),
            ("put", PRODUTOS + "/{id}/disponibilidade", {"disponibilidade": "sem_estoque"}),
            ("delete", PRODUTOS + "/{id}", None),
        ],
        ids=["lista", "disponibilidade", "exclusao"],
    )
    def test_sem_sessao_401_sem_dados(
        self, ambiente: Ambiente, metodo: str, caminho: str, corpo: Any
    ) -> None:
        item = semear(ambiente, "Ração Golden")
        extra = {"json": corpo} if corpo else {}
        resposta = getattr(ambiente.cliente, metodo)(caminho.format(id=item), **extra)
        assert resposta.status_code == 401
        assert "Ração" not in resposta.text
        assert ambiente.banco.produtos[item].disponibilidade is Disponibilidade.A_VENDA
        assert ambiente.banco.auditoria == []

    def test_conta_desativada_401_e_nada_gravado(self, admin: Ambiente) -> None:
        """RN-39: a conta desativada perde a sessão."""
        item = semear(admin, "Ração Golden")
        admin.container.gerir_contas.definir_ativa("loja@dogmania.com.br", ativa=False)
        assert admin.cliente.get(PRODUTOS).status_code == 401
        assert trocar(admin, item, "sem_estoque").status_code == 401
        assert admin.cliente.delete(f"{PRODUTOS}/{item}").status_code == 401
        assert item in admin.banco.produtos and admin.banco.auditoria == []

    def test_escritas_sem_csrf_nao_gravam_nem_auditam(self, admin: Ambiente) -> None:
        item = semear(admin, "Ração Golden")
        del admin.cliente.headers["X-CSRF-Token"]
        assert trocar(admin, item, "sem_estoque").status_code == 403
        assert admin.cliente.delete(f"{PRODUTOS}/{item}").status_code == 403
        assert admin.banco.produtos[item].disponibilidade is Disponibilidade.A_VENDA
        assert admin.banco.auditoria == []


class TestLista:
    def test_formato_do_contrato(self, admin: Ambiente) -> None:
        item = semear(admin, "Ração Golden", selo="Promoção")
        corpo = listar(admin)
        assert set(corpo) == {"itens", "total", "pagina", "tamanho", "total_paginas", "contagem"}
        assert (corpo["total"], corpo["pagina"], corpo["tamanho"], corpo["total_paginas"]) == (
            1,
            1,
            24,
            1,
        )
        assert corpo["contagem"] == {"todos": 1, "a_venda": 1, "sem_estoque": 0, "promocao": 1}
        [lido] = corpo["itens"]
        esquema = CONTRATO["components"]["schemas"]["ProdutoAdmin"]
        assert set(esquema["required"]) <= set(lido) <= set(esquema["properties"])
        assert lido == admin.cliente.get(f"{PRODUTOS}/{item}").json()
        assert lido["categoria"] == {"id": str(CAES), "nome": "Cães"}
        assert lido["selo"] == "Promoção"

    def test_sem_produtos(self, admin: Ambiente) -> None:
        corpo = listar(admin)
        assert corpo["itens"] == [] and corpo["total"] == 0 and corpo["total_paginas"] == 0
        assert corpo["contagem"] == {"todos": 0, "a_venda": 0, "sem_estoque": 0, "promocao": 0}

    def test_busca_filtro_promocao_e_contagens(self, admin: Ambiente) -> None:
        """RN-36, RN-13a; contagem segue a busca e ignora filtro e aba (tech-lead, ADR-007)."""
        semear(admin, "Ração A", horas=1, selo="Promo de Natal")
        semear(admin, "Ração B", horas=2, disponibilidade=SEM_ESTOQUE)
        semear(admin, "Ração C", horas=3, disponibilidade=SEM_ESTOQUE, selo="PROMOÇÃO")
        semear(admin, "Arranhador", categoria="Gatos")
        corpo = listar(admin, busca="racao", disponibilidade="sem_estoque")
        assert [i["nome"] for i in corpo["itens"]] == ["Ração C", "Ração B"]
        assert corpo["total"] == 2
        assert corpo["contagem"] == {"todos": 3, "a_venda": 1, "sem_estoque": 2, "promocao": 2}
        promo = listar(admin, busca="ração", promocao="true")
        assert [i["nome"] for i in promo["itens"]] == ["Ração C", "Ração A"]
        assert promo["contagem"]["todos"] == 3
        assert [i["nome"] for i in listar(admin, busca="GATOS")["itens"]] == ["Arranhador"]
        combinado = listar(admin, disponibilidade="sem_estoque", promocao="true")
        assert [i["nome"] for i in combinado["itens"]] == ["Ração C"]
        assert listar(admin, disponibilidade="todos")["total"] == 4
        a_venda = listar(admin, disponibilidade="a_venda")
        assert [i["nome"] for i in a_venda["itens"]] == ["Ração A", "Arranhador"]
        assert a_venda["contagem"]["todos"] == 4

    def test_paginacao(self, admin: Ambiente) -> None:
        for n in range(5):
            semear(admin, f"Item {n}", horas=n)
        corpo = listar(admin, pagina=3, tamanho=2)
        assert [i["nome"] for i in corpo["itens"]] == ["Item 0"]
        assert (corpo["pagina"], corpo["tamanho"], corpo["total_paginas"]) == (3, 2, 3)
        alem = listar(admin, pagina=50, tamanho=2)
        assert alem["itens"] == [] and alem["total"] == 5

    @pytest.mark.parametrize(
        "params",
        [
            {"busca": "x" * 101},
            {"pagina": 0},
            {"tamanho": 61},
            {"tamanho": 0},
            {"disponibilidade": "xyz"},
            {"promocao": "talvez"},
        ],
    )
    def test_parametro_invalido_422(self, admin: Ambiente, params: dict[str, Any]) -> None:
        assert admin.cliente.get(PRODUTOS, params=params).status_code == 422

    def test_limites_aceitos(self, admin: Ambiente) -> None:
        semear(admin, "Ração Golden")
        assert listar(admin, tamanho=60)["tamanho"] == 60
        assert listar(admin, busca="x" * 100)["total"] == 0
        for vazia in ("", "   "):
            assert listar(admin, busca=vazia)["contagem"]["todos"] == 1

    def test_leitura_nao_altera_nada(self, admin: Ambiente) -> None:
        semear(admin, "Ração Golden")
        antes = admin.banco.copia()
        listar(admin, busca="ração")
        assert admin.banco.produtos == antes.produtos and admin.banco.auditoria == []

    def test_banco_fora_do_ar_503_e_nao_lista_vazia(self, admin: Ambiente) -> None:
        admin.banco.indisponivel = True
        resposta = admin.cliente.get(PRODUTOS)
        assert resposta.status_code == 503
        assert resposta.json()["codigo"] == "servico_indisponivel"

    def test_sem_cache(self, admin: Ambiente) -> None:
        assert admin.cliente.get(PRODUTOS).headers["cache-control"] == "no-store"


class TestDisponibilidade:
    def test_sem_estoque_sai_do_site_e_volta(self, admin: Ambiente) -> None:
        """RN-19, RN-20: o site público reflete a troca logo após a confirmação."""
        item = semear(admin, "Ração Golden")
        resposta = trocar(admin, item, "sem_estoque")
        assert resposta.status_code == 200, resposta.text
        corpo = resposta.json()
        assert corpo["id"] == str(item) and corpo["disponibilidade"] == "sem_estoque"
        assert admin.cliente.get(f"/api/produtos/{item}").status_code == 404
        assert admin.cliente.get("/api/produtos").json()["total"] == 0
        assert admin.cliente.get("/api/destaques").json() == []
        # RN-19: continua no painel, em Todos e em Sem estoque.
        assert listar(admin)["total"] == 1
        assert listar(admin, disponibilidade="sem_estoque")["total"] == 1
        de_volta = trocar(admin, item, "a_venda")
        assert de_volta.status_code == 200 and de_volta.json()["disponibilidade"] == "a_venda"
        assert admin.cliente.get(f"/api/produtos/{item}").status_code == 200
        acoes = [r.acao for r in admin.banco.auditoria]
        assert acoes == [AcaoAuditoria.DISPONIBILIDADE, AcaoAuditoria.DISPONIBILIDADE]

    def test_repetir_o_mesmo_estado_200_com_o_produto(self, admin: Ambiente) -> None:
        """US-F11: outra conta já marcou o mesmo estado → 200 com o produto confirmado."""
        item = semear(admin, "Ração Golden", disponibilidade=SEM_ESTOQUE)
        antes = admin.cliente.get(f"{PRODUTOS}/{item}").json()
        resposta = trocar(admin, item, "sem_estoque")
        assert resposta.status_code == 200
        assert resposta.json() == antes
        assert admin.banco.auditoria == []

    def test_inexistente_ou_id_de_outro_tipo_404(self, admin: Ambiente) -> None:
        """Anti-IDOR: o id de uma categoria não acha produto."""
        for alvo in (uuid4(), CAES):
            resposta = trocar(admin, alvo, "sem_estoque")
            assert resposta.status_code == 404
            assert resposta.json()["codigo"] == "nao_encontrado"
        assert admin.banco.auditoria == []

    @pytest.mark.parametrize(
        "corpo", [{}, {"disponibilidade": "esgotado"}, {"disponibilidade": None}, []]
    )
    def test_corpo_invalido_422(self, admin: Ambiente, corpo: Any) -> None:
        item = semear(admin, "Ração Golden")
        resposta = admin.cliente.put(f"{PRODUTOS}/{item}/disponibilidade", json=corpo)
        assert resposta.status_code == 422
        assert admin.banco.auditoria == []

    def test_id_que_nao_e_uuid_422(self, admin: Ambiente) -> None:
        assert trocar(admin, "abc", "sem_estoque").status_code == 422

    def test_banco_fora_do_ar_503_sem_gravar(self, admin: Ambiente) -> None:
        item = semear(admin, "Ração Golden")
        admin.banco.falhar_proximo_commit = True
        assert trocar(admin, item, "sem_estoque").status_code == 503
        assert admin.banco.produtos[item].disponibilidade is Disponibilidade.A_VENDA
        assert admin.banco.auditoria == []


class TestExclusao:
    def test_exclui_204_audita_e_some_de_tudo(self, admin: Ambiente) -> None:
        """RN-17, RN-38."""
        item = semear(admin, "Ração Golden")
        resposta = admin.cliente.delete(f"{PRODUTOS}/{item}")
        assert resposta.status_code == 204 and resposta.content == b""
        assert admin.cliente.get(f"{PRODUTOS}/{item}").status_code == 404
        assert admin.cliente.get(f"/api/produtos/{item}").status_code == 404
        assert listar(admin)["total"] == 0
        [registro] = admin.banco.auditoria
        assert registro.acao is AcaoAuditoria.EXCLUSAO and registro.item_id == item
        assert registro.antes is not None and registro.antes["nome"] == "Ração Golden"
        assert registro.depois is None

    def test_ja_excluido_ou_id_de_outro_tipo_404(self, admin: Ambiente) -> None:
        item = semear(admin, "Ração Golden")
        assert admin.cliente.delete(f"{PRODUTOS}/{item}").status_code == 204
        for alvo in (item, CAES):
            resposta = admin.cliente.delete(f"{PRODUTOS}/{alvo}")
            assert resposta.status_code == 404
        assert len(admin.banco.auditoria) == 1

    def test_id_que_nao_e_uuid_422(self, admin: Ambiente) -> None:
        assert admin.cliente.delete(f"{PRODUTOS}/abc").status_code == 422

    def test_banco_fora_do_ar_503_mantem_o_produto(self, admin: Ambiente) -> None:
        item = semear(admin, "Ração Golden")
        admin.banco.falhar_proximo_commit = True
        assert admin.cliente.delete(f"{PRODUTOS}/{item}").status_code == 503
        assert item in admin.banco.produtos and admin.banco.auditoria == []
