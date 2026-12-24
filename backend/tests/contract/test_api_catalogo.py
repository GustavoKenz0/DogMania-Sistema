"""F04/F05 e destaques — rotas públicas do catálogo (caixa preta pela API). Lote 1B."""

from __future__ import annotations

from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest

from dogmania.domain.produto import Produto
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import Disponibilidade, Preco, Selo
from tests.contract.conftest import Ambiente
from tests.fabricas import AGORA, produto

CHAVES_RESUMO = {"id", "nome", "preco", "categoria", "subcategoria", "selo", "imagem_url"}


def _semear(
    ambiente: Ambiente,
    categoria: str,
    nome: str,
    horas: int = 0,
    sub: str | None = None,
    **extra: Any,
) -> Produto:
    cat = ambiente.banco.categorias[id_categoria_inicial(categoria)]
    item = produto(
        cat,
        nome,
        agora=AGORA + timedelta(hours=horas),
        subcategoria_id=id_subcategoria_inicial(categoria, sub) if sub else None,
        **extra,
    )
    ambiente.banco.semear_produtos(item)
    return item


def _nomes(corpo: dict[str, Any] | list[dict[str, Any]]) -> list[str]:
    itens = corpo["itens"] if isinstance(corpo, dict) else corpo
    return [i["nome"] for i in itens]


class TestListagem:
    def test_so_a_venda_com_paginacao_padrao(self, ambiente: Ambiente) -> None:
        _semear(ambiente, "Cães", "Visível")
        _semear(ambiente, "Cães", "Oculto", disponibilidade=Disponibilidade.SEM_ESTOQUE)
        resposta = ambiente.cliente.get("/api/produtos")
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert _nomes(corpo) == ["Visível"]
        assert (corpo["total"], corpo["pagina"], corpo["tamanho"], corpo["total_paginas"]) == (
            1,
            1,
            12,
            1,
        )
        assert set(corpo["itens"][0]) == CHAVES_RESUMO
        assert "Oculto" not in resposta.text

    def test_resumo_com_classificacao_preco_e_selo(self, ambiente: Ambiente) -> None:
        item = _semear(ambiente, "Cães", "Ração", sub="Ração")
        ambiente.banco.produtos[item.id].preco = Preco("1299.90")
        ambiente.banco.produtos[item.id].selo = Selo("Promoção")
        resumo = ambiente.cliente.get("/api/produtos").json()["itens"][0]
        assert resumo["preco"] == "1299.90"
        assert resumo["categoria"] == {"id": str(id_categoria_inicial("Cães")), "nome": "Cães"}
        assert resumo["subcategoria"]["nome"] == "Ração"
        assert resumo["selo"] == "Promoção"

    def test_busca_categoria_e_subcategoria_combinadas(self, ambiente: Ambiente) -> None:
        _semear(ambiente, "Cães", "Ração Premium", sub="Ração")
        _semear(ambiente, "Gatos", "Ração Gato", sub="Ração")
        _semear(ambiente, "Cães", "Coleira")
        caes = id_categoria_inicial("Cães")
        assert _nomes(
            ambiente.cliente.get(
                "/api/produtos", params={"busca": "RACAO", "categoria": str(caes)}
            ).json()
        ) == ["Ração Premium"]
        secao = id_subcategoria_inicial("Rações", "Ração para cães")
        assert _nomes(
            ambiente.cliente.get("/api/produtos", params={"subcategoria": str(secao)}).json()
        ) == ["Ração Premium"]

    def test_doze_por_pagina_mais_recentes_primeiro(self, ambiente: Ambiente) -> None:
        for i in range(13):
            _semear(ambiente, "Cães", f"P{i:02}", horas=i)
        primeira = ambiente.cliente.get("/api/produtos").json()
        assert len(primeira["itens"]) == 12 and primeira["itens"][0]["nome"] == "P12"
        segunda = ambiente.cliente.get("/api/produtos", params={"pagina": 2}).json()
        assert _nomes(segunda) == ["P00"] and segunda["total_paginas"] == 2

    def test_categoria_inexistente_devolve_vazio(self, ambiente: Ambiente) -> None:
        _semear(ambiente, "Cães", "Item")
        corpo = ambiente.cliente.get("/api/produtos", params={"categoria": str(uuid4())}).json()
        assert corpo["itens"] == [] and corpo["total"] == 0

    def test_parametros_fora_do_contrato_sao_recusados_sem_vazar(self, ambiente: Ambiente) -> None:
        """O contrato v0 declara pagina >= 1, ids UUID e busca até 100 (a tela normaliza)."""
        for params in ({"pagina": 0}, {"categoria": "abc"}, {"busca": "x" * 101}):
            resposta = ambiente.cliente.get("/api/produtos", params=params)
            assert resposta.status_code == 422
            assert resposta.json()["codigo"] == "dados_invalidos"

    def test_banco_fora_do_ar_responde_503(self, ambiente: Ambiente) -> None:
        ambiente.banco.indisponivel = True
        resposta = ambiente.cliente.get("/api/produtos")
        assert resposta.status_code == 503
        corpo = resposta.json()
        assert corpo["codigo"] == "servico_indisponivel"
        assert "catálogo" in corpo["mensagem"]

    def test_rota_publica_sem_sessao_e_sem_cache_privado(self, ambiente: Ambiente) -> None:
        resposta = ambiente.cliente.get("/api/produtos")
        assert resposta.status_code == 200
        assert "set-cookie" not in resposta.headers


class TestProduto:
    def test_detalhe_do_produto_a_venda(self, ambiente: Ambiente) -> None:
        item = _semear(ambiente, "Gatos", "Arranhador", descricao="De sisal.")
        resposta = ambiente.cliente.get(f"/api/produtos/{item.id}")
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert corpo["descricao"] == "De sisal." and corpo["nome"] == "Arranhador"
        assert set(corpo) == CHAVES_RESUMO | {"descricao", "fotos_extras"}

    def test_sem_estoque_e_inexistente_tem_o_mesmo_404_sem_dados(self, ambiente: Ambiente) -> None:
        oculto = _semear(
            ambiente,
            "Cães",
            "Produto Secreto",
            disponibilidade=Disponibilidade.SEM_ESTOQUE,
        )
        respostas = [
            ambiente.cliente.get(f"/api/produtos/{oculto.id}"),
            ambiente.cliente.get(f"/api/produtos/{uuid4()}"),
        ]
        assert [r.status_code for r in respostas] == [404, 404]
        assert respostas[0].json() == respostas[1].json()
        assert respostas[0].json()["codigo"] == "nao_encontrado"
        assert "Secreto" not in respostas[0].text and "10.00" not in respostas[0].text

    def test_id_que_nao_e_uuid(self, ambiente: Ambiente) -> None:
        assert ambiente.cliente.get("/api/produtos/abc").status_code == 422


class TestRelacionados:
    def test_ate_4_da_mesma_categoria(self, ambiente: Ambiente) -> None:
        aberto = _semear(ambiente, "Cães", "Aberto", horas=50)
        for i in range(6):
            _semear(ambiente, "Cães", f"Cão {i}", horas=i)
        _semear(ambiente, "Gatos", "Gato", horas=99)
        corpo = ambiente.cliente.get(f"/api/produtos/{aberto.id}/relacionados").json()
        assert _nomes(corpo) == ["Cão 5", "Cão 4", "Cão 3", "Cão 2"]
        assert all(i["categoria"]["nome"] == "Cães" for i in corpo)

    def test_sem_outros_da_categoria(self, ambiente: Ambiente) -> None:
        aberto = _semear(ambiente, "Peixes", "Aquário")
        _semear(ambiente, "Cães", "Outro")
        assert ambiente.cliente.get(f"/api/produtos/{aberto.id}/relacionados").json() == []

    def test_produto_sem_estoque_404(self, ambiente: Ambiente) -> None:
        oculto = _semear(ambiente, "Cães", "Oculto", disponibilidade=Disponibilidade.SEM_ESTOQUE)
        _semear(ambiente, "Cães", "Outro")
        resposta = ambiente.cliente.get(f"/api/produtos/{oculto.id}/relacionados")
        assert resposta.status_code == 404
        assert "Outro" not in resposta.text


class TestDestaques:
    def test_quatro_mais_recentes_a_venda(self, ambiente: Ambiente) -> None:
        for i in range(6):
            _semear(ambiente, "Cães", f"P{i}", horas=i)
        _semear(ambiente, "Cães", "Oculto", horas=99, disponibilidade=Disponibilidade.SEM_ESTOQUE)
        corpo = ambiente.cliente.get("/api/destaques").json()
        assert _nomes(corpo) == ["P5", "P4", "P3", "P2"]

    def test_banco_fora_do_ar(self, ambiente: Ambiente) -> None:
        ambiente.banco.indisponivel = True
        assert ambiente.cliente.get("/api/destaques").status_code == 503


class TestOrdenacao:
    """RN-48 com o parâmetro ``ordem`` aprovado no ADR-004 (seção 3)."""

    def _semear_precos(self, ambiente: Ambiente) -> None:
        for nome, preco, horas in [
            ("Médio", "50.00", 0),
            ("Barato", "9.90", 1),
            ("Caro", "500.00", 2),
        ]:
            item = _semear(ambiente, "Cães", nome, horas=horas)
            ambiente.banco.produtos[item.id].preco = Preco(preco)

    def test_cada_ordem(self, ambiente: Ambiente) -> None:
        self._semear_precos(ambiente)
        esperado = {
            "recentes": ["Caro", "Barato", "Médio"],
            "menor_preco": ["Barato", "Médio", "Caro"],
            "maior_preco": ["Caro", "Médio", "Barato"],
            "nome": ["Barato", "Caro", "Médio"],
        }
        for ordem, nomes in esperado.items():
            corpo = ambiente.cliente.get("/api/produtos", params={"ordem": ordem}).json()
            assert _nomes(corpo) == nomes, ordem

    def test_ordem_desconhecida_volta_ao_padrao_sem_erro(self, ambiente: Ambiente) -> None:
        self._semear_precos(ambiente)
        for valor in ("qualquer", "", "MENOR_PRECO", "x" * 500):
            resposta = ambiente.cliente.get("/api/produtos", params={"ordem": valor})
            assert resposta.status_code == 200, valor
            assert _nomes(resposta.json()) == ["Caro", "Barato", "Médio"]

    def test_ordem_combina_com_filtros_e_pagina(self, ambiente: Ambiente) -> None:
        for i in range(13):
            item = _semear(ambiente, "Cães", f"P{i:02}", horas=i)
            ambiente.banco.produtos[item.id].preco = Preco(f"{i + 1}.00")
        _semear(ambiente, "Gatos", "Gato barato")
        params = {
            "categoria": str(id_categoria_inicial("Cães")),
            "ordem": "menor_preco",
            "pagina": 2,
        }
        assert _nomes(ambiente.cliente.get("/api/produtos", params=params).json()) == ["P12"]

    def test_contrato_declara_ordem_opcional(self, ambiente: Ambiente) -> None:
        esquema = ambiente.cliente.get("/api/openapi.json").json()
        parametros = esquema["paths"]["/api/produtos"]["get"]["parameters"]
        ordem = next(p for p in parametros if p["name"] == "ordem")
        assert ordem["required"] is False
        assert "recentes" in ordem["description"] and "menor_preco" in ordem["description"]


class TestRevisaoIndependente:
    """Ressalvas da revisão independente de 15/12/2026."""

    @pytest.mark.parametrize("pagina", ["200000000", "1" + "0" * 30])
    def test_pagina_enorme_responde_200_vazia(self, ambiente: Ambiente, pagina: str) -> None:
        _semear(ambiente, "Cães", "Item")
        resposta = ambiente.cliente.get(f"/api/produtos?pagina={pagina}")
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert corpo["itens"] == [] and corpo["total"] == 1

    def test_caractere_de_controle_na_busca_e_ignorado(self, ambiente: Ambiente) -> None:
        _semear(ambiente, "Cães", "Ração Premium")
        resposta = ambiente.cliente.get("/api/produtos?busca=%00ra%C3%A7%C3%A3o%1F")
        assert resposta.status_code == 200
        assert _nomes(resposta.json()) == ["Ração Premium"]
        assert ambiente.cliente.get("/api/produtos?busca=%00").json()["total"] == 1

    @pytest.mark.parametrize(
        "caminho",
        [
            "/api/produtos",
            "/api/produtos/{id}",
            "/api/produtos/{id}/relacionados",
            "/api/destaques",
        ],
    )
    def test_catalogo_nao_fica_em_cache(self, ambiente: Ambiente, caminho: str) -> None:
        """RN-19: marcar Sem estoque precisa valer na hora, sem resposta guardada."""
        item = _semear(ambiente, "Cães", "Item")
        resposta = ambiente.cliente.get(caminho.format(id=item.id))
        assert resposta.status_code == 200
        assert resposta.headers["cache-control"] == "no-store"

    def test_404_do_produto_tambem_sem_cache(self, ambiente: Ambiente) -> None:
        resposta = ambiente.cliente.get(f"/api/produtos/{uuid4()}")
        assert resposta.status_code == 404 and resposta.headers["cache-control"] == "no-store"

    def test_loja_continua_cacheavel(self, ambiente: Ambiente) -> None:
        assert "cache-control" not in ambiente.cliente.get("/api/loja").headers
