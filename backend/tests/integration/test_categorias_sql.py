"""F03 com PostgreSQL real: ligações múltiplas (ADR-005), cascata, unicidade e auditoria na
mesma transação. Pulado sem DOGMANIA_TEST_DATABASE_URL; obrigatório no CI."""

from __future__ import annotations

import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any
from uuid import uuid4

import pytest
from sqlalchemy import Engine, event, text

from dogmania.adapters.outbound.memoria import RelogioFixo
from dogmania.adapters.outbound.sqlalchemy.migracoes import aplicar_migracoes, desfazer_migracoes
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
from dogmania.application.use_cases.categorias import GerirCategorias, ListarCategorias
from dogmania.domain.categoria import Categoria, Subcategoria, ligar
from dogmania.domain.erros import RegraVioladaError
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import Disponibilidade, NomeCategoria, NomeSubcategoria
from tests.fabricas import ADMIN, AGORA, produto

CAES = id_categoria_inicial("Cães")
RACOES = id_categoria_inicial("Rações")
HIGIENE = id_categoria_inicial("Higiene")
RACAO_CAES = id_subcategoria_inicial("Cães", "Ração")
PARA_CAES = id_subcategoria_inicial("Rações", "Ração para cães")
SHAMPOOS = id_subcategoria_inicial("Higiene", "Shampoos e Condicionadores")
BELEZA_CAES = id_subcategoria_inicial("Cães", "Beleza e Limpeza")
BELEZA_GATOS = id_subcategoria_inicial("Gatos", "Beleza e Limpeza")


@pytest.fixture
def uow(banco_limpo: Engine) -> FabricaUnitOfWorkSql:
    return FabricaUnitOfWorkSql(banco_limpo)


@pytest.fixture
def gerir(uow: FabricaUnitOfWorkSql) -> GerirCategorias:
    return GerirCategorias(uow, RelogioFixo(AGORA))


def _contar(motor: Engine, sql: str, **params: object) -> int:
    with motor.connect() as conn:
        return int(conn.execute(text(sql), params).scalar_one())


def _ligadas(uow: FabricaUnitOfWorkSql, sub_id: object) -> set[object]:
    for categoria in ListarCategorias(uow).executar():
        for sub in categoria.subcategorias:
            if sub.id == sub_id:
                return set(sub.ligadas_ids)
    raise AssertionError("subcategoria não existe")


class TestRepositorio:
    def test_semente_carrega_ligacoes_nos_dois_sentidos(self, uow: FabricaUnitOfWorkSql) -> None:
        with uow() as u:
            caes = u.categorias.obter(CAES)
            racoes = u.categorias.obter(RACOES)
        assert caes is not None and racoes is not None
        assert caes.subcategoria(RACAO_CAES).ligadas_ids == {PARA_CAES}  # type: ignore[union-attr]
        assert racoes.subcategoria(PARA_CAES).ligadas_ids == {RACAO_CAES}  # type: ignore[union-attr]

    def test_varias_ligacoes_guardadas_uma_vez_cada(
        self, uow: FabricaUnitOfWorkSql, banco_limpo: Engine
    ) -> None:
        with uow() as u:
            categorias = {c.id: c for c in u.categorias.listar()}
            higiene = categorias[HIGIENE]
            shampoos = higiene.subcategoria(SHAMPOOS)
            assert shampoos is not None
            for categoria in categorias.values():
                for sub in categoria.subcategorias:
                    if sub.id in (BELEZA_CAES, BELEZA_GATOS):
                        ligar(shampoos, sub)
            u.categorias.salvar(higiene)
            u.commit()
        assert _contar(banco_limpo, "select count(*) from ligacoes_subcategorias") == 20
        assert _ligadas(uow, BELEZA_GATOS) == {SHAMPOOS}

    def test_remover_subcategoria_desfaz_ligacoes_em_cascata(
        self, uow: FabricaUnitOfWorkSql, banco_limpo: Engine
    ) -> None:
        with uow() as u:
            u.categorias.remover_subcategoria(PARA_CAES)
            u.commit()
        assert _contar(banco_limpo, "select count(*) from ligacoes_subcategorias") == 17
        assert _ligadas(uow, RACAO_CAES) == set()

    def test_banco_recusa_autoligacao_e_par_invertido(self, banco_limpo: Engine) -> None:
        a, b = sorted([RACAO_CAES, PARA_CAES])
        for x, y in ((a, a), (b, a)):
            with pytest.raises(Exception), banco_limpo.begin() as conn:  # noqa: B017 - CHECK
                conn.execute(
                    text("insert into ligacoes_subcategorias values (:x, :y)"), {"x": x, "y": y}
                )

    def test_nome_repetido_vira_regra_violada(self, uow: FabricaUnitOfWorkSql) -> None:
        """Gravações concorrentes: o índice único decide e a API responde 409, não 500."""
        with pytest.raises(RegraVioladaError), uow() as u:
            u.categorias.adicionar(Categoria.nova(NomeCategoria("Répteis"), ordem=9))
            u.categorias.adicionar(Categoria.nova(NomeCategoria("RÉPTEIS"), ordem=10))

    def test_subcategoria_repetida_vira_regra_violada(self, uow: FabricaUnitOfWorkSql) -> None:
        with uow() as u:
            caes = u.categorias.obter(CAES)
            assert caes is not None
            caes.subcategorias.append(
                Subcategoria(
                    id=uuid4(), categoria_id=CAES, nome=NomeSubcategoria("RAÇÃO"), ordem=99
                )
            )
            with pytest.raises(RegraVioladaError):
                u.categorias.salvar(caes)


class TestCasosDeUsoNoBanco:
    def test_criar_ligar_editar_e_excluir(
        self, gerir: GerirCategorias, uow: FabricaUnitOfWorkSql, banco_limpo: Engine
    ) -> None:
        nova = gerir.criar_subcategoria(ADMIN, HIGIENE, "Perfumes", [BELEZA_CAES, BELEZA_GATOS])
        assert _ligadas(uow, BELEZA_CAES) == {nova.id}
        gerir.editar_subcategoria(ADMIN, HIGIENE, nova.id, "Colônias", [BELEZA_GATOS])
        assert _ligadas(uow, BELEZA_CAES) == set()
        assert _ligadas(uow, nova.id) == {BELEZA_GATOS}
        gerir.excluir_subcategoria(ADMIN, HIGIENE, nova.id)
        assert _ligadas(uow, BELEZA_GATOS) == set()
        # criação + 2 ligações; edição + 1 desfeita; exclusão + 1 desfeita
        assert _contar(banco_limpo, "select count(*) from registros_auditoria") == 7

    def test_renomear_categoria_mantem_produtos(
        self, gerir: GerirCategorias, uow: FabricaUnitOfWorkSql
    ) -> None:
        with uow() as u:
            caes = u.categorias.obter(CAES)
            assert caes is not None
            item = produto(caes, subcategoria_id=RACAO_CAES)
            u.produtos.adicionar(item)
            u.commit()
        vista = gerir.renomear_categoria(ADMIN, CAES, "Cachorros")
        assert vista.quantidade_produtos == 1
        with uow() as u:
            lido = u.produtos.obter(item.id)
        assert lido is not None and lido.categoria_id == CAES

    def test_excluir_com_produtos_nao_muda_nada(
        self, gerir: GerirCategorias, uow: FabricaUnitOfWorkSql, banco_limpo: Engine
    ) -> None:
        with uow() as u:
            caes = u.categorias.obter(CAES)
            assert caes is not None
            u.produtos.adicionar(produto(caes, subcategoria_id=RACAO_CAES))
            u.commit()
        with pytest.raises(RegraVioladaError):
            gerir.excluir_subcategoria(ADMIN, CAES, RACAO_CAES)
        with pytest.raises(RegraVioladaError):
            gerir.excluir_categoria(ADMIN, CAES)
        assert _contar(banco_limpo, "select count(*) from registros_auditoria") == 0
        assert _ligadas(uow, RACAO_CAES) == {PARA_CAES}

    def test_excluir_categoria_sem_produtos(
        self, gerir: GerirCategorias, uow: FabricaUnitOfWorkSql, banco_limpo: Engine
    ) -> None:
        gerir.excluir_categoria(ADMIN, RACOES)
        assert _contar(banco_limpo, "select count(*) from categorias") == 7
        assert _contar(banco_limpo, "select count(*) from ligacoes_subcategorias") == 9
        assert _ligadas(uow, RACAO_CAES) == set()


class TestEscritaConcorrente:
    """ADR-005 2.7: duas contas gravando ao mesmo tempo (RN-38, RN-45)."""

    def test_salvar_com_objeto_antigo_nao_apaga_o_que_outro_criou(
        self, uow: FabricaUnitOfWorkSql
    ) -> None:
        with uow() as antigo:
            caes_antigo = antigo.categorias.obter(CAES)
            assert caes_antigo is not None
            # Outra conexão cria uma subcategoria e confirma no meio do caminho.
            with uow() as outro:
                caes = outro.categorias.obter(CAES)
                assert caes is not None
                nova = caes.adicionar_subcategoria(NomeSubcategoria("Mochilas"))
                outro.categorias.salvar(caes)
                outro.commit()
            caes_antigo.renomear(NomeCategoria("Cachorros"))
            antigo.categorias.salvar(caes_antigo)
            antigo.commit()
        with uow() as u:
            lido = u.categorias.obter(CAES)
        assert lido is not None and lido.possui_subcategoria(nova.id)
        assert lido.nome.valor == "Cachorros"

    def test_salvar_aplica_so_a_diferenca_das_ligacoes(
        self, uow: FabricaUnitOfWorkSql, banco_limpo: Engine
    ) -> None:
        with uow() as antigo:
            higiene = antigo.categorias.obter(HIGIENE)
            assert higiene is not None
            with uow() as outro:
                caes = outro.categorias.obter(CAES)
                assert caes is not None
                beleza = caes.subcategoria(BELEZA_CAES)
                assert beleza is not None
                beleza.ligadas_ids.add(PARA_CAES)  # ligação fora da categoria Higiene
                outro.categorias.salvar(caes)
                outro.commit()
            antigo.categorias.salvar(higiene)  # nada mudou em Higiene
            antigo.commit()
        assert BELEZA_CAES in _ligadas(uow, PARA_CAES)
        assert _contar(banco_limpo, "select count(*) from ligacoes_subcategorias") == 19

    def test_trava_serializa_as_escritas(
        self, uow: FabricaUnitOfWorkSql, gerir: GerirCategorias, banco_limpo: Engine
    ) -> None:
        concluida = threading.Event()
        falhas: list[BaseException] = []

        def segunda_conta() -> None:
            try:
                gerir.criar_subcategoria(ADMIN, CAES, "Mochilas", [])
            except BaseException as erro:
                falhas.append(erro)
            finally:
                concluida.set()

        with uow() as primeira:
            primeira.categorias.bloquear_para_escrita()
            caes = primeira.categorias.obter(CAES)
            assert caes is not None
            linha = threading.Thread(target=segunda_conta)
            linha.start()
            time.sleep(0.5)
            assert not concluida.is_set(), "a segunda escrita devia esperar a trava"
            caes.adicionar_subcategoria(NomeSubcategoria("Roupas de Chuva"))
            primeira.categorias.salvar(caes)
            primeira.commit()
        assert concluida.wait(10)
        linha.join()
        assert falhas == []
        with uow() as u:
            lido = u.categorias.obter(CAES)
        assert lido is not None
        nomes = {s.nome.valor for s in lido.subcategorias}
        assert {"Mochilas", "Roupas de Chuva"} <= nomes
        assert _contar(banco_limpo, "select count(*) from registros_auditoria") == 1

    def test_produto_criado_entre_a_contagem_e_a_exclusao_vira_409(
        self, uow: FabricaUnitOfWorkSql
    ) -> None:
        """A FK RESTRICT decide; a resposta é "mova os produtos", não 503."""
        with uow() as outro:
            caes = outro.categorias.obter(CAES)
            assert caes is not None
            outro.produtos.adicionar(produto(caes, subcategoria_id=RACAO_CAES))
            outro.commit()
        with pytest.raises(RegraVioladaError) as erro, uow() as u:
            u.categorias.remover_subcategoria(RACAO_CAES)
        assert erro.value.codigo == "subcategoria_com_produtos"
        with pytest.raises(RegraVioladaError) as erro, uow() as u:
            u.categorias.remover(CAES)
        assert erro.value.codigo == "categoria_com_produtos"


class TestMigracao0003:
    def test_copia_pares_reciprocos_e_extras_e_volta(self, banco_limpo: Engine) -> None:
        url = banco_limpo.url.render_as_string(hide_password=False)
        desfazer_migracoes(url, "0002")
        extra = uuid4()
        with banco_limpo.begin() as conn:
            # Recíproco: Cães › Ração passa a apontar de volta para Rações › Ração para cães.
            conn.execute(
                text("update subcategorias set associada_a_id = :b where id = :a"),
                {"a": RACAO_CAES, "b": PARA_CAES},
            )
            # Extra: subcategoria nova de Higiene ligada a Cães › Beleza e Limpeza.
            conn.execute(
                text(
                    "insert into subcategorias (id, categoria_id, nome, ordem, associada_a_id)"
                    " values (:id, :c, 'Perfumes', 99, :b)"
                ),
                {"id": extra, "c": HIGIENE, "b": BELEZA_CAES},
            )
        aplicar_migracoes(url, "0003")
        assert _contar(banco_limpo, "select count(*) from ligacoes_subcategorias") == 19
        assert (
            _contar(
                banco_limpo,
                "select count(*) from ligacoes_subcategorias"
                " where :x in (subcategoria_a_id, subcategoria_b_id)",
                x=extra,
            )
            == 1
        )
        desfazer_migracoes(url, "-1")
        assert (
            _contar(
                banco_limpo, "select count(*) from subcategorias where associada_a_id is not null"
            )
            >= 19
        )
        aplicar_migracoes(url)
        assert _contar(banco_limpo, "select count(*) from ligacoes_subcategorias") == 19


@contextmanager
def _consultas(motor: Engine) -> Iterator[list[str]]:
    """Guarda cada comando que chega ao banco enquanto o bloco roda."""
    comandos: list[str] = []

    def anotar(_c: Any, _cur: Any, comando: str, *_resto: Any) -> None:
        comandos.append(comando)

    event.listen(motor, "before_cursor_execute", anotar)
    try:
        yield comandos
    finally:
        event.remove(motor, "before_cursor_execute", anotar)


class TestConsultasDaListaAdmin:
    """T-10 (ADR-011): a lista do painel não conta produtos item por item."""

    def test_numero_de_consultas_nao_cresce_com_os_itens(
        self, gerir: GerirCategorias, banco_limpo: Engine
    ) -> None:
        with _consultas(banco_limpo) as antes:
            gerir.listar()
        for i in range(3):
            nova = gerir.criar_categoria(ADMIN, f"Extra {i}")
            for j in range(4):
                gerir.criar_subcategoria(ADMIN, nova.id, f"Sub {j}", [])
        with _consultas(banco_limpo) as depois:
            assert len(gerir.listar()) == 11
        # categorias, subcategorias, ligações e uma única contagem agrupada
        assert len(antes) == 4, antes
        assert len(depois) == 4, depois

    def test_contagens_iguais_as_do_banco_item_a_item(
        self, gerir: GerirCategorias, uow: FabricaUnitOfWorkSql
    ) -> None:
        with uow() as u:
            categorias = {c.id: c for c in u.categorias.listar()}
            for _ in range(2):
                u.produtos.adicionar(produto(categorias[CAES], subcategoria_id=RACAO_CAES))
            u.produtos.adicionar(produto(categorias[CAES], subcategoria_id=BELEZA_CAES))
            u.produtos.adicionar(
                produto(
                    categorias[CAES],
                    subcategoria_id=RACAO_CAES,
                    disponibilidade=Disponibilidade.SEM_ESTOQUE,
                )
            )
            u.produtos.adicionar(produto(categorias[RACOES], subcategoria_id=PARA_CAES))
            u.produtos.adicionar(produto(categorias[RACOES]))  # sem subcategoria (RN-11)
            u.commit()
        lista = gerir.listar()
        por_categoria = {c.id: c.quantidade_produtos for c in lista}
        por_sub = {s.id: s.quantidade_produtos for c in lista for s in c.subcategorias}
        with uow() as u:
            assert por_categoria == {i: u.produtos.contar_por_categoria(i) for i in por_categoria}
            assert por_sub == {i: u.produtos.contar_por_subcategoria(i) for i in por_sub}
        assert (por_categoria[CAES], por_categoria[RACOES], por_categoria[HIGIENE]) == (4, 2, 0)
        # Subcategorias ligadas (RN-12) não somam os produtos uma da outra.
        assert (por_sub[RACAO_CAES], por_sub[PARA_CAES], por_sub[BELEZA_CAES]) == (3, 1, 1)
        assert sum(por_sub.values()) == 5
