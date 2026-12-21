"""F08, F11 e F12 no PostgreSQL: lista do painel, disponibilidade e exclusão (Lote 2A · T-06).

Cobre o que só o banco garante: busca por nome ou categoria com ``dogmania_normalizar``,
curingas do LIKE, contagens no mesmo instante da página, trava da linha e auditoria na mesma
transação (RN-38, RNF-20).
"""

from __future__ import annotations

import contextlib
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier, Lock
from uuid import UUID, uuid4

import pytest
from sqlalchemy import Engine, create_engine, text

from dogmania.adapters.outbound.memoria import (
    ArmazenamentoImagemEmMemoria,
    BancoEmMemoria,
    RelogioFixo,
)
from dogmania.adapters.outbound.memoria.consultas import ConsultaProdutosAdminEmMemoria
from dogmania.adapters.outbound.sqlalchemy.catalogo import CatalogoPublicoSql
from dogmania.adapters.outbound.sqlalchemy.consultas_admin import ConsultaProdutosAdminSql
from dogmania.adapters.outbound.sqlalchemy.repositorios import AuditoriaSql
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.inbound.produtos import ConsultaProdutosAdmin
from dogmania.application.ports.outbound.consultas import FiltroCatalogo, FiltroProdutosAdmin
from dogmania.application.ports.outbound.paginacao import PedidoPagina
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.use_cases.produtos import GerirProdutos, ListarProdutosAdmin
from dogmania.domain.erros import ItemNaoEncontrado
from dogmania.domain.produto import Produto
from dogmania.domain.taxonomia_inicial import id_categoria_inicial
from dogmania.domain.valores import Disponibilidade, Selo
from tests.fabricas import ADMIN, AGORA, produto

A_VENDA, SEM_ESTOQUE = Disponibilidade.A_VENDA, Disponibilidade.SEM_ESTOQUE
SIMULTANEOS = 8


class RelogioQueAvanca(RelogioPort):
    """Um milissegundo a mais a cada leitura: ordena os registros feitos em paralelo."""

    def __init__(self) -> None:
        self._trava = Lock()
        self._atual = AGORA

    def agora(self) -> datetime:
        with self._trava:
            self._atual += timedelta(milliseconds=1)
            return self._atual


class Cenario:
    def __init__(self, motor: Engine) -> None:
        self.motor = motor
        self.uow = FabricaUnitOfWorkSql(motor)
        self.consulta = ConsultaProdutosAdminSql(motor)
        imagens = ArmazenamentoImagemEmMemoria()
        self.listar = ListarProdutosAdmin(self.uow, self.consulta, imagens.url_publica)
        self.gerir = GerirProdutos(self.uow, imagens, RelogioFixo(AGORA + timedelta(days=1)))
        self.memoria = BancoEmMemoria.com_taxonomia_inicial()

    def semear(
        self,
        nome: str,
        categoria: str = "Cães",
        horas: int = 0,
        disponibilidade: Disponibilidade = A_VENDA,
        selo: str | None = None,
    ) -> Produto:
        """Grava no PostgreSQL e no banco em memória, para comparar os dois adaptadores."""
        with self.uow() as u:
            cat = u.categorias.obter(id_categoria_inicial(categoria))
            assert cat is not None
            item = produto(
                cat, nome, agora=AGORA + timedelta(hours=horas), disponibilidade=disponibilidade
            )
            item.selo = Selo.opcional(selo)
            u.produtos.adicionar(item)
            u.commit()
        self.memoria.semear_produtos(item)
        return item

    def nomes(
        self,
        termo: str | None = None,
        disponibilidade: Disponibilidade | None = None,
        promocao: bool = False,
    ) -> list[str]:
        consulta = ConsultaProdutosAdmin(
            termo=termo, disponibilidade=disponibilidade, promocao=promocao
        )
        return [p.nome for p in self.listar.executar(consulta).itens]

    def contar(self, tabela: str) -> int:
        with self.motor.connect() as conn:
            return int(conn.execute(text(f"select count(*) from {tabela}")).scalar_one())  # noqa: S608


@pytest.fixture
def c(banco_limpo: Engine) -> Cenario:
    return Cenario(banco_limpo)


# ---------- F08: lista ----------


def test_busca_por_nome_ou_categoria_sem_caixa_e_sem_acento(c: Cenario) -> None:
    """RN-36: nome ou categoria; a descrição não entra."""
    c.semear("Ração Golden", horas=2)
    c.semear("Arranhador", categoria="Gatos", horas=1)
    c.semear("Coleira", horas=0)
    assert c.nomes(termo="RACAO") == ["Ração Golden"]
    assert c.nomes(termo="gatos") == ["Arranhador"]
    assert c.nomes(termo="caes") == ["Ração Golden", "Coleira"]
    assert c.nomes(termo="descrição") == []


def test_busca_nao_atravessa_nome_e_categoria(c: Cenario) -> None:
    """RN-36: nome **ou** categoria."""
    c.semear("Ração 15 kg")
    assert c.nomes(termo="kg cã") == []
    assert c.nomes(termo="cã") == ["Ração 15 kg"]


def test_conexao_volta_ao_pool_sem_ficar_so_de_leitura(banco_limpo: Engine) -> None:
    """A lista usa REPEATABLE READ só de leitura; a escrita seguinte na mesma conexão grava."""
    motor = create_engine(banco_limpo.url, pool_size=1, max_overflow=0)
    try:
        c = Cenario(motor)
        c.listar.executar(ConsultaProdutosAdmin(termo="ração"))
        item = c.semear("Ração Golden")
        c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)
        with motor.connect() as conn:
            assert conn.execute(text("show transaction_read_only")).scalar_one() == "off"
            assert conn.execute(text("show statement_timeout")).scalar_one() == "0"
    finally:
        motor.dispose()


def test_curingas_e_controle_sao_texto(c: Cenario) -> None:
    c.semear("Bola 100% borracha")
    c.semear("Bola 1000 borracha", horas=1)
    c.semear("Bola_grande", horas=2)
    assert c.nomes(termo="100%") == ["Bola 100% borracha"]
    assert c.nomes(termo="a_g") == ["Bola_grande"]
    assert c.nomes(termo="\x00bola_") == ["Bola_grande"]


def test_filtros_aba_e_contagens(c: Cenario) -> None:
    """Contagem segue a busca e ignora filtro e aba (tech-lead 16/12/2026, ADR-007)."""
    c.semear("Ração A", horas=1, selo="Promo de Natal")
    c.semear("Ração B", horas=2, disponibilidade=SEM_ESTOQUE)
    c.semear("Ração C", horas=3, disponibilidade=SEM_ESTOQUE, selo="PROMOÇÃO")
    c.semear("Arranhador", categoria="Gatos", selo="promoção")
    resultado = c.listar.executar(ConsultaProdutosAdmin(termo="ração", disponibilidade=SEM_ESTOQUE))
    assert [i.nome for i in resultado.itens] == ["Ração C", "Ração B"]
    assert resultado.total == 2
    contagem = resultado.contagem
    assert (contagem.todos, contagem.a_venda, contagem.sem_estoque, contagem.promocao) == (
        3,
        1,
        2,
        2,
    )
    assert c.nomes(promocao=True) == ["Ração C", "Ração A", "Arranhador"]
    assert c.nomes(promocao=True, disponibilidade=A_VENDA) == ["Ração A", "Arranhador"]


def test_igual_ao_adaptador_em_memoria(c: Cenario) -> None:
    """O dublê dos testes de contrato responde o mesmo que o PostgreSQL."""
    for n in range(7):
        c.semear(
            f"Ração {n}",
            categoria="Gatos" if n % 3 == 0 else "Cães",
            horas=n % 4,  # datas repetidas: o id desempata
            disponibilidade=SEM_ESTOQUE if n % 2 else A_VENDA,
            selo="Promoção" if n % 3 == 1 else None,
        )
    memoria = ConsultaProdutosAdminEmMemoria(c.memoria)
    for filtro in (
        FiltroProdutosAdmin(),
        FiltroProdutosAdmin(termo="gatos"),
        FiltroProdutosAdmin(disponibilidade=SEM_ESTOQUE, pagina=PedidoPagina(2, 2)),
        FiltroProdutosAdmin(termo="racao", promocao=True),
        FiltroProdutosAdmin(pagina=PedidoPagina(3, 3)),
    ):
        sql, esperado = c.consulta.listar(filtro), memoria.listar(filtro)
        assert [p.id for p in sql.pagina.itens] == [p.id for p in esperado.pagina.itens], filtro
        assert sql.pagina.total == esperado.pagina.total
        assert sql.contagem == esperado.contagem


def test_paginas_sem_repetir_nem_pular(c: Cenario) -> None:
    ids = {c.semear(f"Item {n}", horas=n % 2).id for n in range(9)}
    vistos: list[UUID] = []
    for pagina in range(1, 4):
        vistos += [
            i.id for i in c.listar.executar(ConsultaProdutosAdmin(pagina=pagina, tamanho=4)).itens
        ]
    assert len(vistos) == 9 and set(vistos) == ids


def test_pagina_alem_do_fim_e_enorme_informam_o_total(c: Cenario) -> None:
    c.semear("Único")
    for pagina in (5, 200_000_000, 10**30):
        resultado = c.listar.executar(ConsultaProdutosAdmin(pagina=pagina))
        assert resultado.itens == [] and resultado.total == 1
        assert resultado.contagem.todos == 1


def test_banco_inacessivel_vira_servico_indisponivel() -> None:
    motor = create_engine(
        "postgresql+psycopg://x:y@127.0.0.1:1/nada", connect_args={"connect_timeout": 1}
    )
    with pytest.raises(ServicoIndisponivel):
        Cenario(motor).listar.executar(ConsultaProdutosAdmin())


# ---------- F11: disponibilidade ----------


def test_troca_reflete_no_catalogo_publico(c: Cenario) -> None:
    """RN-19, RN-20: depois do commit o site já não mostra; ao voltar, mostra."""
    item = c.semear("Ração Golden")
    publico = CatalogoPublicoSql(c.motor)
    c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)
    assert publico.obter_a_venda(item.id) is None
    assert publico.buscar(FiltroCatalogo()).total == 0
    assert publico.destaques() == []
    assert c.nomes(disponibilidade=SEM_ESTOQUE) == ["Ração Golden"]
    c.gerir.alterar_disponibilidade(ADMIN, item.id, A_VENDA)
    assert publico.obter_a_venda(item.id) is not None
    assert [p.id for p in publico.buscar(FiltroCatalogo()).itens] == [item.id]
    assert [p.id for p in publico.destaques()] == [item.id]
    with c.motor.connect() as conn:
        linhas = conn.execute(
            text(
                "select acao, antes->>'disponibilidade', depois->>'disponibilidade' "
                "from registros_auditoria order by antes->>'disponibilidade'"
            )
        ).all()
    assert [tuple(linha) for linha in linhas] == [
        ("disponibilidade", "a_venda", "sem_estoque"),
        ("disponibilidade", "sem_estoque", "a_venda"),
    ]


def test_repetir_o_mesmo_estado_nao_grava(c: Cenario) -> None:
    item = c.semear("Ração Golden", disponibilidade=SEM_ESTOQUE)
    vista = c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)
    assert vista.disponibilidade is SEM_ESTOQUE and vista.atualizado_em == item.atualizado_em
    assert c.contar("registros_auditoria") == 0


def test_auditoria_falha_desfaz_a_troca_e_a_exclusao(
    c: Cenario, monkeypatch: pytest.MonkeyPatch
) -> None:
    """RN-38, RNF-20: mudança e registro na mesma transação."""
    item = c.semear("Ração Golden")

    def falhar(*_: object) -> None:
        raise ConnectionError("queda no meio da transação")

    with monkeypatch.context() as m:
        m.setattr(AuditoriaSql, "registrar", falhar)
        with pytest.raises(ServicoIndisponivel):
            c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)
        with pytest.raises(ServicoIndisponivel):
            c.gerir.excluir(ADMIN, item.id)
    assert c.gerir.obter(item.id).disponibilidade is A_VENDA
    assert c.contar("registros_auditoria") == 0


def test_trocas_simultaneas_formam_uma_corrente(c: Cenario) -> None:
    """RN-45: com a trava da linha, o "antes" de cada registro é o "depois" do anterior."""
    gerir = GerirProdutos(c.uow, ArmazenamentoImagemEmMemoria(), RelogioQueAvanca())
    for _ in range(3):
        item = c.semear(f"Item {uuid4()}")
        largada = Barrier(SIMULTANEOS, timeout=30)

        def trocar(n: int, item: Produto = item, largada: Barrier = largada) -> None:
            largada.wait()
            gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE if n % 2 else A_VENDA)

        with ThreadPoolExecutor(SIMULTANEOS) as grupo:
            list(grupo.map(trocar, range(SIMULTANEOS)))
        with c.motor.connect() as conn:
            pares = conn.execute(
                text(
                    "select antes->>'disponibilidade', depois->>'disponibilidade' "
                    "from registros_auditoria where item_id = :id order by ocorrido_em"
                ),
                {"id": item.id},
            ).all()
        assert pares and pares[0][0] == "a_venda"
        assert all(pares[n + 1][0] == pares[n][1] for n in range(len(pares) - 1))
        assert gerir.obter(item.id).disponibilidade.value == pares[-1][1]


# ---------- F12: exclusão ----------


def test_exclusao_apaga_audita_e_some_do_site(c: Cenario) -> None:
    """RN-17, RN-38."""
    item = c.semear("Ração Golden")
    c.gerir.excluir(ADMIN, item.id)
    assert c.contar("produtos") == 0
    assert CatalogoPublicoSql(c.motor).obter_a_venda(item.id) is None
    with c.motor.connect() as conn:
        [registro] = conn.execute(
            text("select acao, item_id, item_nome, antes, depois from registros_auditoria")
        ).all()
    assert (registro.acao, registro.item_id, registro.item_nome) == (
        "exclusao",
        item.id,
        "Ração Golden",
    )
    assert registro.antes == item.instantaneo() and registro.depois is None


def test_exclusoes_simultaneas_apagam_uma_vez(c: Cenario) -> None:
    """Duas contas excluem o mesmo produto: uma confirma, as outras recebem 404."""
    item = c.semear("Ração Golden")
    largada = Barrier(SIMULTANEOS, timeout=30)

    def excluir(_: int) -> str:
        largada.wait()
        try:
            c.gerir.excluir(ADMIN, item.id)
        except ItemNaoEncontrado:
            return "404"
        return "204"

    with ThreadPoolExecutor(SIMULTANEOS) as grupo:
        resultados = sorted(grupo.map(excluir, range(SIMULTANEOS)))
    assert resultados == ["204"] + ["404"] * (SIMULTANEOS - 1)
    assert c.contar("registros_auditoria") == 1


def test_troca_antes_e_depois_da_exclusao(c: Cenario) -> None:
    """As duas ordens, sem depender do escalonamento das threads."""
    primeiro, segundo = c.semear("Primeiro"), c.semear("Segundo")
    c.gerir.alterar_disponibilidade(ADMIN, primeiro.id, SEM_ESTOQUE)
    c.gerir.excluir(ADMIN, primeiro.id)
    c.gerir.excluir(ADMIN, segundo.id)
    with pytest.raises(ItemNaoEncontrado):
        c.gerir.alterar_disponibilidade(ADMIN, segundo.id, SEM_ESTOQUE)
    with c.motor.connect() as conn:
        linhas = conn.execute(
            text(
                "select item_id, acao, antes->>'disponibilidade' from registros_auditoria "
                "where acao = 'exclusao'"
            )
        ).all()
    assert {(i, a) for i, _, a in linhas} == {
        (primeiro.id, "sem_estoque"),
        (segundo.id, "a_venda"),
    }
    assert c.contar("registros_auditoria") == 3


def test_exclusao_durante_a_troca_nao_deixa_registro_orfao(c: Cenario) -> None:
    """Troca e exclusão disputando a linha: o que chegar depois da exclusão recebe 404."""
    for _ in range(5):
        item = c.semear(f"Item {uuid4()}")
        largada = Barrier(2, timeout=30)

        def trocar(item: Produto = item, largada: Barrier = largada) -> None:
            largada.wait()
            with contextlib.suppress(ItemNaoEncontrado):
                c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)

        def excluir(item: Produto = item, largada: Barrier = largada) -> None:
            largada.wait()
            c.gerir.excluir(ADMIN, item.id)

        with ThreadPoolExecutor(2) as grupo:
            for futuro in [grupo.submit(trocar), grupo.submit(excluir)]:
                futuro.result()
    assert c.contar("produtos") == 0
    with c.motor.connect() as conn:
        linhas = conn.execute(
            text("select item_id, acao, antes->>'disponibilidade' from registros_auditoria")
        ).all()
    trocados = {item_id for item_id, acao, _ in linhas if acao == "disponibilidade"}
    exclusoes = {item_id: antes for item_id, acao, antes in linhas if acao == "exclusao"}
    assert len(exclusoes) == 5 and sum(acao == "exclusao" for _, acao, _ in linhas) == 5
    # Troca registrada só se veio antes: a exclusão do mesmo item já viu o Sem estoque.
    for item_id, antes in exclusoes.items():
        assert antes == ("sem_estoque" if item_id in trocados else "a_venda")
