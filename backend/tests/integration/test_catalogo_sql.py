"""F04/F05 com PostgreSQL real: CatalogoPublicoSql e casos de uso sobre a taxonomia semeada.

Cobre o que só o banco garante: ``dogmania_normalizar`` (unaccent + lower), curingas do LIKE,
ordenação por preço NUMERIC e por nome normalizado, e as ligações da RN-12 vindas da semente.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest
from sqlalchemy import Engine, select, text

from dogmania.adapters.outbound.sqlalchemy.catalogo import CatalogoPublicoSql, condicao_de_busca
from dogmania.adapters.outbound.sqlalchemy.tabelas import produtos
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
from dogmania.application.catalogo_tipos import OrdemCatalogo
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.inbound.catalogo import ConsultaCatalogo
from dogmania.application.ports.outbound.consultas import FiltroCatalogo
from dogmania.application.use_cases.catalogo import (
    BuscarCatalogo,
    ListarDestaques,
    ListarRelacionados,
    ObterProdutoPublico,
)
from dogmania.domain.erros import ItemNaoEncontrado
from dogmania.domain.produto import Produto
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import Disponibilidade, Preco
from tests.fabricas import AGORA, produto


class Cenario:
    def __init__(self, motor: Engine) -> None:
        self.uow = FabricaUnitOfWorkSql(motor)
        self.consultas = CatalogoPublicoSql(motor)
        self.buscar = BuscarCatalogo(self.uow, self.consultas, lambda c: f"/imagens/{c}")
        self.obter = ObterProdutoPublico(self.uow, self.consultas, lambda c: f"/imagens/{c}")
        self.relacionados = ListarRelacionados(self.uow, self.consultas, lambda c: c)
        self.destaques = ListarDestaques(self.uow, self.consultas, lambda c: c)

    def semear(
        self,
        categoria: str,
        nome: str,
        horas: int = 0,
        sub: str | None = None,
        preco: str = "10.00",
        **extra: Any,
    ) -> Produto:
        with self.uow() as u:
            cat = u.categorias.obter(id_categoria_inicial(categoria))
            assert cat is not None
            item = produto(
                cat,
                nome,
                agora=AGORA + timedelta(hours=horas),
                subcategoria_id=id_subcategoria_inicial(categoria, sub) if sub else None,
                **extra,
            )
            item.preco = Preco(preco)
            u.produtos.adicionar(item)
            u.commit()
        return item

    def nomes(self, consulta: ConsultaCatalogo) -> list[str]:
        return [p.nome for p in self.buscar.executar(consulta).itens]


@pytest.fixture
def cenario(banco_limpo: Engine) -> Cenario:
    return Cenario(banco_limpo)


def test_nunca_devolve_sem_estoque(cenario: Cenario) -> None:
    visivel = cenario.semear("Cães", "Visível")
    oculto = cenario.semear("Cães", "Oculto", horas=5, disponibilidade=Disponibilidade.SEM_ESTOQUE)
    assert cenario.nomes(ConsultaCatalogo()) == ["Visível"]
    assert cenario.consultas.obter_a_venda(oculto.id) is None
    assert cenario.consultas.obter_a_venda(visivel.id) is not None
    assert [p.nome for p in cenario.destaques.executar()] == ["Visível"]
    with pytest.raises(ItemNaoEncontrado):
        cenario.obter.executar(oculto.id)


def test_busca_sem_caixa_e_sem_acento_no_nome_e_na_descricao(cenario: Cenario) -> None:
    cenario.semear("Cães", "Ração Premium")
    cenario.semear("Cães", "Bifinho", descricao="Petisco sabor FRANGÃO.")
    cenario.semear("Cães", "Coleira")
    assert cenario.nomes(ConsultaCatalogo(termo="RACAO prem")) == ["Ração Premium"]
    assert cenario.nomes(ConsultaCatalogo(termo="frangao")) == ["Bifinho"]
    assert len(cenario.nomes(ConsultaCatalogo(termo="  "))) == 3


def test_curingas_do_like_sao_texto(cenario: Cenario) -> None:
    cenario.semear("Cães", "Desconto 100% real")
    cenario.semear("Cães", "Outro item")
    assert cenario.nomes(ConsultaCatalogo(termo="100%")) == ["Desconto 100% real"]
    assert cenario.nomes(ConsultaCatalogo(termo="o_i")) == []
    assert cenario.nomes(ConsultaCatalogo(termo="\\")) == []


def test_classificacao_compartilhada_da_semente(cenario: Cenario) -> None:
    cenario.semear("Cães", "Ração em Cães", sub="Ração")
    cenario.semear("Rações", "Ração em Rações", sub="Ração para cães")
    cenario.semear("Gatos", "Ração de gato", sub="Ração")
    secao = id_subcategoria_inicial("Rações", "Ração para cães")
    esperado = {"Ração em Cães", "Ração em Rações"}
    assert set(cenario.nomes(ConsultaCatalogo(subcategoria_id=secao))) == esperado
    caes = id_categoria_inicial("Cães")
    assert set(cenario.nomes(ConsultaCatalogo(categoria_id=caes))) == esperado
    racoes = id_categoria_inicial("Rações")
    assert "Ração de gato" in cenario.nomes(ConsultaCatalogo(categoria_id=racoes))
    assert cenario.nomes(ConsultaCatalogo(subcategoria_id=uuid4())) == []
    assert cenario.nomes(ConsultaCatalogo(categoria_id=uuid4())) == []


@pytest.mark.parametrize(
    ("ordem", "esperado"),
    [
        (OrdemCatalogo.RECENTES, ["caro", "Água barata", "médio"]),
        (OrdemCatalogo.MENOR_PRECO, ["Água barata", "médio", "caro"]),
        (OrdemCatalogo.MAIOR_PRECO, ["caro", "médio", "Água barata"]),
        (OrdemCatalogo.NOME, ["Água barata", "caro", "médio"]),
    ],
)
def test_ordenacoes(cenario: Cenario, ordem: OrdemCatalogo, esperado: list[str]) -> None:
    cenario.semear("Cães", "médio", horas=0, preco="50.00")
    cenario.semear("Cães", "Água barata", horas=1, preco="9.90")
    cenario.semear("Cães", "caro", horas=2, preco="500000.00")
    assert cenario.nomes(ConsultaCatalogo(ordem=ordem)) == esperado


def test_paginacao_de_12_com_total(cenario: Cenario) -> None:
    for i in range(13):
        cenario.semear("Cães", f"P{i:02}", horas=i)
    primeira = cenario.buscar.executar(ConsultaCatalogo())
    assert (primeira.total, primeira.total_paginas, len(primeira.itens)) == (13, 2, 12)
    assert primeira.itens[0].nome == "P12"
    assert cenario.nomes(ConsultaCatalogo(pagina=2)) == ["P00"]
    assert cenario.nomes(ConsultaCatalogo(pagina=3)) == []


def test_relacionados_so_da_mesma_categoria(cenario: Cenario) -> None:
    aberto = cenario.semear("Peixes", "Aquário", horas=10)
    cenario.semear("Peixes", "Filtro", horas=1)
    cenario.semear("Peixes", "Oculto", horas=2, disponibilidade=Disponibilidade.SEM_ESTOQUE)
    for i in range(4):
        cenario.semear("Cães", f"Cão {i}", horas=20 + i)
    assert [p.nome for p in cenario.relacionados.executar(aberto.id)] == ["Filtro"]


def test_destaques_quatro_mais_recentes(cenario: Cenario) -> None:
    for i in range(6):
        cenario.semear("Gatos", f"P{i}", horas=i)
    assert [p.nome for p in cenario.destaques.executar()] == ["P5", "P4", "P3", "P2"]


def test_filtro_direto_no_adaptador_com_conjunto_vazio(cenario: Cenario) -> None:
    cenario.semear("Cães", "Item", sub="Ração")
    vazio = cenario.consultas.buscar(FiltroCatalogo(subcategorias=frozenset()))
    assert vazio.total == 0 and vazio.itens == []


def test_banco_inacessivel_vira_servico_indisponivel() -> None:
    from sqlalchemy import create_engine

    motor = create_engine(
        "postgresql+psycopg://x:y@127.0.0.1:1/nada", connect_args={"connect_timeout": 1}
    )
    cenario = Cenario(motor)
    with pytest.raises(ServicoIndisponivel):
        cenario.buscar.executar(ConsultaCatalogo())


def test_pagina_enorme_e_busca_com_controle_nao_derrubam(cenario: Cenario) -> None:
    """Revisão 15/12: OFFSET fora do INTEGER e ``\\x00`` no psycopg viravam 503."""
    cenario.semear("Cães", "Ração Premium")
    for pagina in (200_000_000, 10**30):
        resultado = cenario.buscar.executar(ConsultaCatalogo(pagina=pagina))
        assert resultado.itens == [] and resultado.total == 1
    assert cenario.nomes(ConsultaCatalogo(termo="\x00ração")) == ["Ração Premium"]


def test_pagina_vazia_ainda_informa_o_total(cenario: Cenario) -> None:
    cenario.semear("Cães", "Único")
    resultado = cenario.buscar.executar(ConsultaCatalogo(pagina=3))
    assert resultado.itens == [] and resultado.total == 1


def test_busca_usa_o_indice_trigram(cenario: Cenario, banco_limpo: Engine) -> None:
    for i in range(30):
        cenario.semear("Cães", f"Produto número {i}", descricao=f"Descrição {i} do item.")
    consulta = select(produtos.c.id).where(condicao_de_busca("número 1"))
    with banco_limpo.begin() as conexao:
        conexao.execute(text("SET LOCAL enable_seqscan = off"))
        compilada = consulta.compile(dialect=conexao.dialect)
        plano = conexao.exec_driver_sql(f"EXPLAIN {compilada}", compilada.params).scalars().all()
    assert any("ix_produtos_busca_trgm" in linha for linha in plano), plano
