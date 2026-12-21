"""F08, F11 e F12 — lista do painel, disponibilidade e exclusão definitiva (Lote 2A · T-06).

Regras: RN-13a, RN-17 a RN-21, RN-36 a RN-38, RN-45.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID, uuid4

import pytest

from dogmania.adapters.outbound.memoria import (
    ArmazenamentoImagemEmMemoria,
    BancoEmMemoria,
    RelogioFixo,
    UnitOfWorkEmMemoria,
)
from dogmania.adapters.outbound.memoria.consultas import (
    CatalogoPublicoEmMemoria,
    ConsultaProdutosAdminEmMemoria,
)
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.inbound.produtos import ConsultaProdutosAdmin
from dogmania.application.ports.outbound.consultas import (
    ConsultaProdutosAdminPort,
    ContagemProdutos,
    FiltroProdutosAdmin,
    ResultadoProdutosAdmin,
)
from dogmania.application.ports.outbound.paginacao import Pagina
from dogmania.application.ports.outbound.servicos import FormatoImagem
from dogmania.application.use_cases.catalogo import ObterProdutoPublico
from dogmania.application.use_cases.produtos import GerirProdutos, ListarProdutosAdmin
from dogmania.domain.auditoria import AcaoAuditoria, TipoItemAuditoria
from dogmania.domain.conta import AdminAutenticado, Papel
from dogmania.domain.erros import ItemNaoEncontrado
from dogmania.domain.produto import Produto
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import Disponibilidade, ImagemProduto, Selo
from tests.fabricas import ADMIN, AGORA, produto

CAES = id_categoria_inicial("Cães")
GATOS = id_categoria_inicial("Gatos")
RACAO_CAES = id_subcategoria_inicial("Cães", "Ração")
A_VENDA, SEM_ESTOQUE = Disponibilidade.A_VENDA, Disponibilidade.SEM_ESTOQUE
DONO = AdminAutenticado(
    conta_id=UUID("00000000-0000-4000-8000-000000000002"), papel=Papel.SUPER_ADMIN
)


@dataclass
class Cenario:
    banco: BancoEmMemoria
    relogio: RelogioFixo
    imagens: ArmazenamentoImagemEmMemoria
    gerir: GerirProdutos
    listar: ListarProdutosAdmin
    publico: ObterProdutoPublico

    def semear(
        self,
        nome: str,
        categoria: str = "Cães",
        horas: int = 0,
        disponibilidade: Disponibilidade = A_VENDA,
        selo: str | None = None,
    ) -> Produto:
        item = produto(
            self.banco.categorias[id_categoria_inicial(categoria)],
            nome=nome,
            agora=AGORA + timedelta(hours=horas),
            disponibilidade=disponibilidade,
        )
        item.selo = Selo.opcional(selo)
        self.banco.semear_produtos(item)
        return item


@pytest.fixture
def c() -> Cenario:
    banco = BancoEmMemoria.com_taxonomia_inicial()
    relogio = RelogioFixo(AGORA)
    imagens = ArmazenamentoImagemEmMemoria()

    def uow() -> UnitOfWorkEmMemoria:
        return UnitOfWorkEmMemoria(banco)

    return Cenario(
        banco,
        relogio,
        imagens,
        GerirProdutos(uow, imagens, relogio),
        ListarProdutosAdmin(uow, ConsultaProdutosAdminEmMemoria(banco), imagens.url_publica),
        ObterProdutoPublico(uow, CatalogoPublicoEmMemoria(banco), imagens.url_publica),
    )


class TestListar:
    def test_monta_os_itens_com_categoria_e_contagem(self, c: Cenario) -> None:
        racao = c.semear("Ração Golden", horas=1)
        racao.subcategoria_id = RACAO_CAES
        c.banco.semear_produtos(racao)
        c.semear("Arranhador", categoria="Gatos", horas=2, disponibilidade=SEM_ESTOQUE)
        pagina = c.listar.executar(ConsultaProdutosAdmin())
        assert [i.nome for i in pagina.itens] == ["Arranhador", "Ração Golden"]
        golden = pagina.itens[1]
        assert golden.categoria.nome == "Cães"
        assert golden.subcategoria is not None and golden.subcategoria.nome == "Ração"
        assert golden.imagem_url == "https://exemplo.com/p.webp"
        assert (pagina.total, pagina.pagina, pagina.tamanho, pagina.total_paginas) == (2, 1, 24, 1)
        assert (pagina.contagem.todos, pagina.contagem.a_venda) == (2, 1)
        assert (pagina.contagem.sem_estoque, pagina.contagem.promocao) == (1, 0)

    def test_busca_por_nome_ou_categoria_sem_acento(self, c: Cenario) -> None:
        """RN-36."""
        c.semear("Ração Golden")
        c.semear("Arranhador", categoria="Gatos")
        assert [i.nome for i in c.listar.executar(ConsultaProdutosAdmin(termo="RACAO")).itens] == [
            "Ração Golden"
        ]
        por_categoria = c.listar.executar(ConsultaProdutosAdmin(termo="  gatos "))
        assert [i.nome for i in por_categoria.itens] == ["Arranhador"]

    def test_contagem_segue_a_busca_e_ignora_filtro_e_aba(self, c: Cenario) -> None:
        """Decisão do tech-lead (16/12/2026) e ADR-007: as abas somam o resultado da busca."""
        c.semear("Ração A", selo="Promoção")
        c.semear("Ração B", disponibilidade=SEM_ESTOQUE, selo="promo de natal")
        c.semear("Ração C", disponibilidade=SEM_ESTOQUE)
        c.semear("Coleira", selo="PROMOÇÃO")
        pagina = c.listar.executar(
            ConsultaProdutosAdmin(termo="ração", disponibilidade=SEM_ESTOQUE, promocao=True)
        )
        assert [i.nome for i in pagina.itens] == ["Ração B"]
        assert pagina.total == 1
        contagem = pagina.contagem
        assert (contagem.todos, contagem.a_venda, contagem.sem_estoque) == (3, 1, 2)
        assert contagem.promocao == 2

    def test_paginacao(self, c: Cenario) -> None:
        for n in range(5):
            c.semear(f"Item {n}", horas=n)
        pagina = c.listar.executar(ConsultaProdutosAdmin(pagina=2, tamanho=2))
        assert [i.nome for i in pagina.itens] == ["Item 2", "Item 1"]
        assert (pagina.total, pagina.total_paginas) == (5, 3)
        alem = c.listar.executar(ConsultaProdutosAdmin(pagina=9, tamanho=2))
        assert alem.itens == [] and alem.total == 5 and alem.contagem.todos == 5

    def test_busca_nao_atravessa_nome_e_categoria(self, c: Cenario) -> None:
        """RN-36: nome **ou** categoria; "kg cã" não junta o fim do nome ao começo da categoria."""
        c.semear("Ração 15 kg")
        assert c.listar.executar(ConsultaProdutosAdmin(termo="kg cã")).itens == []

    def test_nao_escreve(self, c: Cenario) -> None:
        """RN-36: a busca não altera os produtos."""
        c.semear("Ração Golden")
        antes = c.banco.copia()
        c.listar.executar(ConsultaProdutosAdmin(termo="ração"))
        assert c.banco.produtos == antes.produtos and c.banco.auditoria == []

    def test_categoria_que_some_durante_a_lista_vira_503(self, c: Cenario) -> None:
        """Nunca um item sem categoria nem uma lista pela metade."""
        orfao = c.semear("Ração Golden")
        orfao.categoria_id = uuid4()

        class ConsultaComOrfao(ConsultaProdutosAdminPort):
            def listar(self, filtro: FiltroProdutosAdmin) -> ResultadoProdutosAdmin:
                return ResultadoProdutosAdmin(
                    pagina=Pagina(itens=[orfao], total=1, pedido=filtro.pagina),
                    contagem=ContagemProdutos(todos=1, a_venda=1, sem_estoque=0),
                )

        listar = ListarProdutosAdmin(
            lambda: UnitOfWorkEmMemoria(c.banco), ConsultaComOrfao(), c.imagens.url_publica
        )
        with pytest.raises(ServicoIndisponivel):
            listar.executar(ConsultaProdutosAdmin())

    def test_banco_fora_do_ar_nunca_vira_lista_vazia(self, c: Cenario) -> None:
        c.banco.indisponivel = True
        with pytest.raises(ServicoIndisponivel):
            c.listar.executar(ConsultaProdutosAdmin())


class TestDisponibilidade:
    def test_sem_estoque_audita_e_some_do_site(self, c: Cenario) -> None:
        """RN-19, RN-38."""
        item = c.semear("Ração Golden")
        c.relogio.avancar(timedelta(minutes=5))
        vista = c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)
        assert vista.disponibilidade is SEM_ESTOQUE
        assert vista.atualizado_em == AGORA + timedelta(minutes=5)
        [registro] = c.banco.auditoria
        assert registro.acao is AcaoAuditoria.DISPONIBILIDADE
        assert registro.tipo_item is TipoItemAuditoria.PRODUTO
        assert (registro.item_id, registro.item_nome) == (item.id, "Ração Golden")
        assert registro.conta_id == ADMIN.conta_id
        assert registro.antes is not None and registro.depois is not None
        assert registro.antes["disponibilidade"] == "a_venda"
        assert registro.depois["disponibilidade"] == "sem_estoque"
        with pytest.raises(ItemNaoEncontrado):
            c.publico.executar(item.id)
        # RN-19: continua no painel.
        assert c.gerir.obter(item.id).disponibilidade is SEM_ESTOQUE

    def test_volta_a_venda_e_reaparece(self, c: Cenario) -> None:
        """RN-20."""
        item = c.semear("Ração Golden", disponibilidade=SEM_ESTOQUE)
        c.gerir.alterar_disponibilidade(ADMIN, item.id, A_VENDA)
        assert c.publico.executar(item.id).nome == "Ração Golden"
        assert c.banco.auditoria[-1].depois == {
            **(c.banco.auditoria[-1].antes or {}),
            "disponibilidade": "a_venda",
        }

    def test_repetir_o_mesmo_estado_devolve_o_produto_sem_novo_registro(self, c: Cenario) -> None:
        """US-F11: outra conta já marcou o mesmo estado → 200 com o produto. Nada mudou, então
        não há o que auditar (RN-38) e a data de atualização fica a mesma."""
        item = c.semear("Ração Golden", disponibilidade=SEM_ESTOQUE)
        c.relogio.avancar(timedelta(minutes=5))
        vista = c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)
        assert vista.disponibilidade is SEM_ESTOQUE
        assert vista.atualizado_em == AGORA
        assert c.banco.auditoria == []

    def test_outra_conta_repete_o_estado_e_vale_o_registro_da_primeira(self, c: Cenario) -> None:
        item = c.semear("Ração Golden")
        c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)
        vista = c.gerir.alterar_disponibilidade(DONO, item.id, SEM_ESTOQUE)
        assert vista.disponibilidade is SEM_ESTOQUE
        [registro] = c.banco.auditoria
        assert registro.conta_id == ADMIN.conta_id

    def test_inexistente_nada_auditado(self, c: Cenario) -> None:
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.alterar_disponibilidade(ADMIN, uuid4(), SEM_ESTOQUE)
        assert c.banco.auditoria == []

    def test_falha_ao_confirmar_nao_muda_nada(self, c: Cenario) -> None:
        """RN-38/RNF-20: troca e registro na mesma transação."""
        item = c.semear("Ração Golden")
        c.banco.falhar_proximo_commit = True
        with pytest.raises(ServicoIndisponivel):
            c.gerir.alterar_disponibilidade(ADMIN, item.id, SEM_ESTOQUE)
        assert c.banco.produtos[item.id].disponibilidade is A_VENDA
        assert c.banco.auditoria == []


class TestExcluir:
    def test_apaga_e_audita_os_valores_antes(self, c: Cenario) -> None:
        """RN-17, RN-38."""
        item = c.semear("Ração Golden")
        c.relogio.avancar(timedelta(minutes=5))
        c.gerir.excluir(ADMIN, item.id)
        assert item.id not in c.banco.produtos
        [registro] = c.banco.auditoria
        assert registro.acao is AcaoAuditoria.EXCLUSAO
        assert (registro.item_id, registro.item_nome) == (item.id, "Ração Golden")
        assert registro.ocorrido_em == AGORA + timedelta(minutes=5)
        assert registro.antes == item.instantaneo() and registro.depois is None
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.obter(item.id)
        with pytest.raises(ItemNaoEncontrado):
            c.publico.executar(item.id)

    def test_arquivo_da_foto_fica_no_volume(self, c: Cenario) -> None:
        """Outro produto pode usar a mesma chave; a limpeza é do Lote 3 (ADR-008, seção 4)."""
        chave = c.imagens.salvar(b"webp", FormatoImagem.WEBP)
        item = c.semear("Ração Golden")
        item.imagem = ImagemProduto.armazenada(chave)
        c.banco.semear_produtos(item)
        c.gerir.excluir(ADMIN, item.id)
        assert c.imagens.existe(chave)

    def test_sem_estoque_tambem_pode_ser_excluido(self, c: Cenario) -> None:
        item = c.semear("Ração Golden", disponibilidade=SEM_ESTOQUE)
        c.gerir.excluir(ADMIN, item.id)
        assert not c.banco.produtos

    def test_inexistente_ou_ja_excluido(self, c: Cenario) -> None:
        item = c.semear("Ração Golden")
        c.gerir.excluir(ADMIN, item.id)
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.excluir(ADMIN, item.id)
        assert len(c.banco.auditoria) == 1

    def test_falha_ao_confirmar_mantem_o_produto(self, c: Cenario) -> None:
        item = c.semear("Ração Golden")
        c.banco.falhar_proximo_commit = True
        with pytest.raises(ServicoIndisponivel):
            c.gerir.excluir(ADMIN, item.id)
        assert item.id in c.banco.produtos and c.banco.auditoria == []
