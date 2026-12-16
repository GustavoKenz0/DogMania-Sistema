"""Adaptadores SQLAlchemy do Lote 0: categorias, produtos (CRUD), auditoria e transação."""

from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import Engine

from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import (
    FabricaUnitOfWorkSql,
)
from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from dogmania.domain.categoria import Categoria
from dogmania.domain.valores import (
    Disponibilidade,
    ImagemProduto,
    NomeCategoria,
    NomeSubcategoria,
    Preco,
    Selo,
)
from tests.fabricas import ADMIN, AGORA, produto


@pytest.fixture
def uow(banco_limpo: Engine) -> FabricaUnitOfWorkSql:
    return FabricaUnitOfWorkSql(banco_limpo)


def _caes(uow: FabricaUnitOfWorkSql) -> Categoria:
    with uow() as u:
        categoria = u.categorias.obter_por_nome(NomeCategoria("CÃES"))
    assert categoria is not None
    return categoria


class TestCategorias:
    def test_lista_na_ordem_com_subcategorias(self, uow: FabricaUnitOfWorkSql) -> None:
        with uow() as u:
            categorias = u.categorias.listar()
        assert [c.nome.valor for c in categorias][:2] == ["Cães", "Gatos"]
        assert categorias[0].subcategorias[0].nome.valor == "Ração"
        assert len(categorias[0].subcategorias) == 13

    def test_criar_renomear_e_remover(self, uow: FabricaUnitOfWorkSql) -> None:
        nova = Categoria.nova(NomeCategoria("Répteis"), ordem=9)
        nova.adicionar_subcategoria(NomeSubcategoria("Terrários"))
        with uow() as u:
            u.categorias.adicionar(nova)
            u.commit()
        with uow() as u:
            salva = u.categorias.obter(nova.id)
            assert salva is not None
            salva.renomear(NomeCategoria("Répteis e Anfíbios"))
            salva.adicionar_subcategoria(NomeSubcategoria("Iluminação"))
            terrarios = next(s for s in salva.subcategorias if s.nome.valor == "Terrários")
            u.categorias.salvar(salva)
            # ADR-005 2.7: salvar não apaga; a exclusão de subcategoria é explícita.
            u.categorias.remover_subcategoria(terrarios.id)
            u.commit()
        with uow() as u:
            lida = u.categorias.obter(nova.id)
            assert lida is not None
            assert lida.nome.valor == "Répteis e Anfíbios"
            assert [s.nome.valor for s in lida.subcategorias] == ["Iluminação"]
            u.categorias.remover(nova.id)
            u.commit()
        with uow() as u:
            assert u.categorias.obter(nova.id) is None

    def test_nao_remove_categoria_com_produtos(self, uow: FabricaUnitOfWorkSql) -> None:
        caes = _caes(uow)
        with uow() as u:
            u.produtos.adicionar(produto(caes))
            u.commit()
        with pytest.raises(Exception), uow() as u:  # noqa: B017 - FK do banco
            u.categorias.remover(caes.id)
            u.commit()


class TestProdutos:
    def test_ida_e_volta_preserva_todos_os_campos(self, uow: FabricaUnitOfWorkSql) -> None:
        caes = _caes(uow)
        item = produto(caes, subcategoria_id=caes.subcategorias[0].id)
        item.preco = Preco("500000.00")
        item.selo = Selo.opcional("Novidade")
        with uow() as u:
            u.produtos.adicionar(item)
            u.commit()
        with uow() as u:
            lido = u.produtos.obter(item.id)
        assert lido == item
        assert lido is not None and lido.preco.valor == Decimal("500000.00")

    def test_imagem_armazenada(self, uow: FabricaUnitOfWorkSql) -> None:
        item = produto(_caes(uow))
        item.imagem = ImagemProduto.armazenada("produtos/abc.webp")
        with uow() as u:
            u.produtos.adicionar(item)
            u.commit()
        with uow() as u:
            lido = u.produtos.obter(item.id)
        assert lido is not None and lido.imagem.chave == "produtos/abc.webp"

    def test_idempotencia_disponibilidade_contagem_e_exclusao(
        self, uow: FabricaUnitOfWorkSql
    ) -> None:
        caes = _caes(uow)
        chave = uuid4()
        item = produto(caes, subcategoria_id=caes.subcategorias[0].id)
        with uow() as u:
            u.produtos.adicionar(item, chave_idempotencia=chave)
            u.commit()
        with uow() as u:
            assert u.produtos.obter_por_chave_idempotencia(chave) == item
            assert u.produtos.contar_por_categoria(caes.id) == 1
            assert u.produtos.contar_por_subcategoria(caes.subcategorias[0].id) == 1
            item.alterar_disponibilidade(Disponibilidade.SEM_ESTOQUE, AGORA)
            u.produtos.salvar(item)
            u.commit()
        with uow() as u:
            lido = u.produtos.obter(item.id)
            assert lido is not None and not lido.esta_a_venda
            u.produtos.remover(item.id)
            u.commit()
        with uow() as u:
            assert u.produtos.obter(item.id) is None


class TestTransacao:
    def test_sem_commit_nada_fica(self, uow: FabricaUnitOfWorkSql) -> None:
        item = produto(_caes(uow))
        with uow() as u:
            u.produtos.adicionar(item)
        with uow() as u:
            assert u.produtos.obter(item.id) is None

    def test_falha_na_auditoria_desfaz_o_produto(self, uow: FabricaUnitOfWorkSql) -> None:
        item = produto(_caes(uow))
        registro = RegistroAuditoria.de(
            ADMIN, AcaoAuditoria.CRIACAO, TipoItemAuditoria.PRODUTO, item.id, "x", AGORA
        )
        with pytest.raises(Exception), uow() as u:  # noqa: B017 - PK repetida no banco
            u.produtos.adicionar(item)
            u.auditoria.registrar(registro)
            u.auditoria.registrar(registro)
            u.commit()
        with uow() as u:
            assert u.produtos.obter(item.id) is None

    def test_produto_e_auditoria_juntos(
        self, uow: FabricaUnitOfWorkSql, banco_limpo: Engine
    ) -> None:
        from sqlalchemy import text

        item = produto(_caes(uow))
        with uow() as u:
            u.produtos.adicionar(item)
            u.auditoria.registrar(
                RegistroAuditoria.de(
                    ADMIN,
                    AcaoAuditoria.CRIACAO,
                    TipoItemAuditoria.PRODUTO,
                    item.id,
                    item.nome.valor,
                    AGORA,
                    depois=item.instantaneo(),
                )
            )
            u.commit()
        with banco_limpo.connect() as conn:
            depois = conn.execute(text("select depois from registros_auditoria")).scalar_one()
        assert depois["preco"] == "10.00"
