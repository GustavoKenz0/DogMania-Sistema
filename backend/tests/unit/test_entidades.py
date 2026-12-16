"""Entidades Produto e Categoria — RN-09 a RN-12, RN-15, RN-18 a RN-20."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest

from dogmania.domain.categoria import LIGACOES_MAX, Categoria, desligar, ligar
from dogmania.domain.erros import ItemNaoEncontrado, RegraVioladaError, ValorInvalido
from dogmania.domain.produto import DadosProduto, Produto
from dogmania.domain.valores import (
    Descricao,
    Disponibilidade,
    ImagemProduto,
    NomeCategoria,
    NomeProduto,
    NomeSubcategoria,
    Preco,
)

AGORA = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)


def _categoria(nome: str = "Cães") -> Categoria:
    return Categoria.nova(NomeCategoria(nome), ordem=1)


def _dados(categoria: Categoria, subcategoria_id: object = None) -> DadosProduto:
    return DadosProduto(
        nome=NomeProduto("Ração Golden"),
        descricao=Descricao("Ração para cães adultos."),
        preco=Preco("199.90"),
        categoria=categoria,
        subcategoria_id=subcategoria_id,  # type: ignore[arg-type]
        selo=None,
        imagem=ImagemProduto.por_url("https://exemplo.com/r.webp"),
    )


class TestCategoria:
    def test_adiciona_subcategoria_unica_sem_caixa(self) -> None:
        caes = _categoria()
        caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        with pytest.raises(RegraVioladaError):
            caes.adicionar_subcategoria(NomeSubcategoria("RAÇÃO"))

    def test_ligacao_vale_nos_dois_sentidos(self) -> None:
        caes = _categoria()
        racao_caes = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        racoes = _categoria("Rações")
        para_caes = racoes.adicionar_subcategoria(NomeSubcategoria("Ração para cães"))
        ligar(para_caes, racao_caes)
        assert para_caes.ligadas_ids == {racao_caes.id}
        assert racao_caes.ligadas_ids == {para_caes.id}
        desligar(racao_caes, para_caes)
        assert para_caes.ligadas_ids == set() == racao_caes.ligadas_ids

    def test_ligacao_na_mesma_categoria_e_permitida(self) -> None:
        """ADR-005: só a autoligação é proibida (a RN-12 não restringe a categoria)."""
        caes = _categoria()
        racao = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        petiscos = caes.adicionar_subcategoria(NomeSubcategoria("Petiscos"))
        ligar(racao, petiscos)
        assert racao.ligadas_ids == {petiscos.id}

    def test_autoligacao_e_proibida(self) -> None:
        caes = _categoria()
        racao = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        with pytest.raises(ValorInvalido) as erro:
            ligar(racao, racao)
        assert erro.value.campo == "ligadas_ids"

    def test_renomear_subcategoria_unica_sem_caixa(self) -> None:
        caes = _categoria()
        racao = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        caes.adicionar_subcategoria(NomeSubcategoria("Petiscos"))
        caes.renomear_subcategoria(racao.id, NomeSubcategoria("RAÇÃO"))
        assert racao.nome.valor == "RAÇÃO"
        with pytest.raises(RegraVioladaError):
            caes.renomear_subcategoria(racao.id, NomeSubcategoria("petiscos"))
        with pytest.raises(ItemNaoEncontrado):
            caes.renomear_subcategoria(uuid4(), NomeSubcategoria("Nova"))

    def test_remover_subcategoria_e_ordem_da_nova(self) -> None:
        caes = _categoria()
        racao = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        petiscos = caes.adicionar_subcategoria(NomeSubcategoria("Petiscos"))
        assert caes.remover_subcategoria(racao.id) is racao
        nova = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        assert nova.ordem == petiscos.ordem + 1
        with pytest.raises(ItemNaoEncontrado):
            caes.remover_subcategoria(uuid4())

    def test_limite_de_ligacoes_nas_duas_pontas(self) -> None:
        """ADR-005: no máximo 50 ligações por subcategoria, contadas sem repetidos."""
        caes = _categoria()
        centro = caes.adicionar_subcategoria(NomeSubcategoria("Centro"))
        outras = [
            caes.adicionar_subcategoria(NomeSubcategoria(f"Sub {i:02d}"))
            for i in range(LIGACOES_MAX + 1)
        ]
        for outra in outras[:LIGACOES_MAX]:
            ligar(outra, centro)  # o limite vale para a ponta "b" também
        ligar(centro, outras[0])  # repetida: não conta de novo
        assert len(centro.ligadas_ids) == LIGACOES_MAX
        with pytest.raises(ValorInvalido) as erro:
            ligar(outras[LIGACOES_MAX], centro)
        assert erro.value.campo == "ligadas_ids"
        assert centro.id not in outras[LIGACOES_MAX].ligadas_ids

    def test_renomear_valida_nome(self) -> None:
        caes = _categoria()
        caes.renomear(NomeCategoria("Cachorros"))
        assert caes.nome.valor == "Cachorros"

    def test_possui_subcategoria(self) -> None:
        caes = _categoria()
        racao = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        assert caes.possui_subcategoria(racao.id)
        assert not caes.possui_subcategoria(uuid4())


class TestProduto:
    def test_novo_comeca_a_venda(self) -> None:
        produto = Produto.novo(_dados(_categoria()), agora=AGORA)
        assert produto.disponibilidade is Disponibilidade.A_VENDA
        assert produto.esta_a_venda
        assert produto.criado_em == AGORA == produto.atualizado_em

    def test_novo_pode_comecar_sem_estoque(self) -> None:
        produto = Produto.novo(
            _dados(_categoria()), agora=AGORA, disponibilidade=Disponibilidade.SEM_ESTOQUE
        )
        assert not produto.esta_a_venda

    def test_subcategoria_precisa_ser_da_categoria(self) -> None:
        caes = _categoria()
        gatos = _categoria("Gatos")
        racao_gatos = gatos.adicionar_subcategoria(NomeSubcategoria("Ração"))
        with pytest.raises(ValorInvalido) as erro:
            Produto.novo(_dados(caes, racao_gatos.id), agora=AGORA)
        assert erro.value.campo == "subcategoria_id"

    def test_aceita_subcategoria_da_categoria(self) -> None:
        caes = _categoria()
        racao = caes.adicionar_subcategoria(NomeSubcategoria("Ração"))
        produto = Produto.novo(_dados(caes, racao.id), agora=AGORA)
        assert produto.subcategoria_id == racao.id
        assert produto.categoria_id == caes.id

    def test_marcar_sem_estoque_e_reativar(self) -> None:
        produto = Produto.novo(_dados(_categoria()), agora=AGORA)
        depois = AGORA + timedelta(minutes=5)
        produto.alterar_disponibilidade(Disponibilidade.SEM_ESTOQUE, agora=depois)
        assert not produto.esta_a_venda
        assert produto.atualizado_em == depois
        produto.alterar_disponibilidade(Disponibilidade.A_VENDA, agora=depois)
        assert produto.esta_a_venda

    def test_instantaneo_para_auditoria_nao_tem_credenciais(self) -> None:
        produto = Produto.novo(_dados(_categoria()), agora=AGORA)
        foto = produto.instantaneo()
        assert foto["nome"] == "Ração Golden"
        assert foto["preco"] == "199.90"
        assert foto["disponibilidade"] == "a_venda"
