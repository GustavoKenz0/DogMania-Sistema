"""Adaptadores em memória: dublês fiéis às portas, usados pelos lotes nos testes unitários."""

from datetime import timedelta

import pytest

from dogmania.adapters.outbound.memoria import (
    BancoEmMemoria,
    CatalogoPublicoEmMemoria,
    ConsultaAuditoriaEmMemoria,
    ConsultaProdutosAdminEmMemoria,
    RelogioFixo,
    SessaoAdminEmMemoria,
    UnitOfWorkEmMemoria,
)
from dogmania.application.ports.outbound.consultas import (
    FiltroAuditoria,
    FiltroCatalogo,
    FiltroProdutosAdmin,
)
from dogmania.application.ports.outbound.paginacao import PedidoPagina
from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from dogmania.domain.taxonomia_inicial import montar_categorias_iniciais
from dogmania.domain.valores import Disponibilidade, NomeCategoria
from tests.fabricas import ADMIN, AGORA, produto


@pytest.fixture
def banco() -> BancoEmMemoria:
    return BancoEmMemoria.com_taxonomia_inicial()


def _categoria(banco: BancoEmMemoria, nome: str):  # type: ignore[no-untyped-def]
    with UnitOfWorkEmMemoria(banco) as uow:
        categoria = uow.categorias.obter_por_nome(NomeCategoria(nome))
    assert categoria is not None
    return categoria


class TestUnitOfWork:
    def test_sem_commit_desfaz_tudo(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        novo = produto(caes)
        with UnitOfWorkEmMemoria(banco) as uow:
            uow.produtos.adicionar(novo)
        with UnitOfWorkEmMemoria(banco) as uow:
            assert uow.produtos.obter(novo.id) is None

    def test_commit_grava_produto_e_auditoria_juntos(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        novo = produto(caes)
        registro = RegistroAuditoria.de(
            ADMIN, AcaoAuditoria.CRIACAO, TipoItemAuditoria.PRODUTO, novo.id, "Ração", AGORA
        )
        with UnitOfWorkEmMemoria(banco) as uow:
            uow.produtos.adicionar(novo)
            uow.auditoria.registrar(registro)
            uow.commit()
        assert banco.auditoria == [registro]
        with UnitOfWorkEmMemoria(banco) as uow:
            assert uow.produtos.obter(novo.id) is not None

    def test_mudanca_em_objeto_lido_nao_vaza_sem_commit(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        with UnitOfWorkEmMemoria(banco) as uow:
            categoria = uow.categorias.obter(caes.id)
            assert categoria is not None
            categoria.renomear(NomeCategoria("Cachorros"))
        assert _categoria(banco, "Cães").nome.valor == "Cães"

    def test_falha_simulada(self, banco: BancoEmMemoria) -> None:
        banco.falhar_proximo_commit = True
        with pytest.raises(ConnectionError), UnitOfWorkEmMemoria(banco) as uow:
            uow.commit()


class TestRepositorios:
    def test_nome_de_categoria_sem_caixa(self, banco: BancoEmMemoria) -> None:
        assert _categoria(banco, "cÃES").nome.valor == "Cães"

    def test_idempotencia(self, banco: BancoEmMemoria) -> None:
        from uuid import uuid4

        chave = uuid4()
        novo = produto(_categoria(banco, "Cães"))
        with UnitOfWorkEmMemoria(banco) as uow:
            uow.produtos.adicionar(novo, chave_idempotencia=chave)
            uow.commit()
        with UnitOfWorkEmMemoria(banco) as uow:
            encontrado = uow.produtos.obter_por_chave_idempotencia(chave)
            assert encontrado is not None and encontrado.id == novo.id

    def test_contagens(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        racao = caes.subcategorias[0]
        banco.semear_produtos(produto(caes, subcategoria_id=racao.id), produto(caes))
        with UnitOfWorkEmMemoria(banco) as uow:
            assert uow.produtos.contar_por_categoria(caes.id) == 2
            assert uow.produtos.contar_por_subcategoria(racao.id) == 1
            contagem = uow.produtos.contar_por_classificacao()
        assert contagem.por_categoria == {caes.id: 2}
        assert contagem.por_subcategoria == {racao.id: 1}
        assert contagem.da_subcategoria(caes.subcategorias[1].id) == 0


class TestCatalogoPublico:
    def test_nunca_devolve_sem_estoque(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        oculto = produto(caes, "Oculto", disponibilidade=Disponibilidade.SEM_ESTOQUE)
        visivel = produto(caes, "Visível")
        banco.semear_produtos(oculto, visivel)
        catalogo = CatalogoPublicoEmMemoria(banco)
        assert [p.id for p in catalogo.buscar(FiltroCatalogo()).itens] == [visivel.id]
        assert catalogo.obter_a_venda(oculto.id) is None
        assert catalogo.destaques() == [visivel]

    def test_busca_sem_caixa_e_sem_acento(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        racao = produto(caes, "Ração Premium")
        banco.semear_produtos(racao, produto(caes, "Coleira"))
        catalogo = CatalogoPublicoEmMemoria(banco)
        assert catalogo.buscar(FiltroCatalogo(termo="RACAO")).itens == [racao]

    def test_filtra_pelos_ids_ja_resolvidos(self, banco: BancoEmMemoria) -> None:
        """ADR-004: as ligações da RN-12 chegam resolvidas; o adaptador só aplica ``IN``."""
        caes = _categoria(banco, "Cães")
        racoes = _categoria(banco, "Rações")
        racao_caes = next(s for s in caes.subcategorias if s.nome.valor == "Ração")
        item = produto(caes, subcategoria_id=racao_caes.id)
        solto = produto(caes, "Sem subcategoria")
        banco.semear_produtos(item, solto)
        catalogo = CatalogoPublicoEmMemoria(banco)
        por_sub = FiltroCatalogo(subcategorias=frozenset({racao_caes.id}))
        assert catalogo.buscar(por_sub).itens == [item]
        assert catalogo.buscar(FiltroCatalogo(subcategorias=frozenset())).itens == []
        por_categoria = FiltroCatalogo(
            categoria_id=racoes.id, subcategorias_da_categoria=frozenset({racao_caes.id})
        )
        assert catalogo.buscar(por_categoria).itens == [item]
        assert catalogo.buscar(FiltroCatalogo(categoria_id=racoes.id)).itens == []

    def test_relacionados_so_da_mesma_categoria(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        gatos = _categoria(banco, "Gatos")
        aberto = produto(caes, "Aberto")
        outro = produto(caes, "Outro")
        banco.semear_produtos(aberto, outro, produto(gatos, "Gato"))
        assert CatalogoPublicoEmMemoria(banco).relacionados(aberto) == [outro]

    def test_destaques_mais_recentes_primeiro(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        itens = [produto(caes, f"P{i}", agora=AGORA + timedelta(hours=i)) for i in range(6)]
        banco.semear_produtos(*itens)
        assert [p.nome.valor for p in CatalogoPublicoEmMemoria(banco).destaques()] == [
            "P5",
            "P4",
            "P3",
            "P2",
        ]

    def test_paginacao(self, banco: BancoEmMemoria) -> None:
        caes = _categoria(banco, "Cães")
        banco.semear_produtos(*[produto(caes, f"P{i:02}") for i in range(5)])
        pagina = CatalogoPublicoEmMemoria(banco).buscar(
            FiltroCatalogo(pagina=PedidoPagina(pagina=2, tamanho=2))
        )
        assert pagina.total == 5 and pagina.total_paginas == 3 and len(pagina.itens) == 2


def test_consulta_admin_conta_por_estado(banco: BancoEmMemoria) -> None:
    caes = _categoria(banco, "Cães")
    banco.semear_produtos(
        produto(caes, "Item A"),
        produto(caes, "Item B", disponibilidade=Disponibilidade.SEM_ESTOQUE),
    )
    resultado = ConsultaProdutosAdminEmMemoria(banco).listar(
        FiltroProdutosAdmin(disponibilidade=Disponibilidade.SEM_ESTOQUE)
    )
    assert [p.nome.valor for p in resultado.pagina.itens] == ["Item B"]
    assert (resultado.contagem.todos, resultado.contagem.a_venda) == (2, 1)
    assert resultado.contagem.sem_estoque == 1


def test_consulta_auditoria_e_expurgo(banco: BancoEmMemoria) -> None:
    from uuid import uuid4

    antigo = RegistroAuditoria.de(
        ADMIN,
        AcaoAuditoria.EXCLUSAO,
        TipoItemAuditoria.PRODUTO,
        uuid4(),
        "X",
        AGORA - timedelta(days=15),
    )
    recente = RegistroAuditoria.de(
        ADMIN, AcaoAuditoria.CRIACAO, TipoItemAuditoria.PRODUTO, uuid4(), "Y", AGORA
    )
    banco.auditoria.extend([antigo, recente])
    consulta = ConsultaAuditoriaEmMemoria(banco)
    assert consulta.consultar(FiltroAuditoria()).itens == [recente, antigo]
    assert consulta.expurgar_anteriores_a(AGORA - timedelta(days=14)) == 1
    assert consulta.consultar(FiltroAuditoria()).itens == [recente]


def test_sessao_em_memoria_so_aceita_token_conhecido() -> None:
    sessoes = SessaoAdminEmMemoria()
    assert sessoes.validar("qualquer", AGORA) is None
    sessao = sessoes.criar(ADMIN, AGORA)
    assert sessoes.validar(sessao.token, AGORA) == ADMIN
    assert sessoes.csrf_confere(sessao.token, sessao.csrf)
    assert not sessoes.csrf_confere(sessao.token, "outro")
    assert sessoes.validar(sessao.token, sessao.expira_em) is None
    sessoes.encerrar(sessao.token)
    assert sessoes.validar(sessao.token, AGORA) is None


def test_relogio_fixo_avanca() -> None:
    relogio = RelogioFixo(AGORA)
    relogio.avancar(timedelta(days=1))
    assert relogio.agora() == AGORA + timedelta(days=1)


def test_taxonomia_tem_ids_iguais_aos_da_semente(banco: BancoEmMemoria) -> None:
    assert [c.id for c in banco.categorias.values()] == [c.id for c in montar_categorias_iniciais()]
