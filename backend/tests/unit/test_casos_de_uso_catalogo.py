"""F04/F05 (e destaques da F01): casos de uso do catálogo público. Lote 1B, ADR-004."""

from __future__ import annotations

import logging
from datetime import timedelta
from uuid import uuid4

import pytest

from dogmania.adapters.outbound.memoria import (
    BancoEmMemoria,
    CatalogoPublicoEmMemoria,
    UnitOfWorkEmMemoria,
)
from dogmania.application.catalogo_tipos import OrdemCatalogo
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.inbound.catalogo import ConsultaCatalogo
from dogmania.application.use_cases.catalogo import (
    BuscarCatalogo,
    ListarDestaques,
    ListarRelacionados,
    ObterProdutoPublico,
)
from dogmania.domain.categoria import Categoria
from dogmania.domain.erros import ItemNaoEncontrado
from dogmania.domain.produto import Produto
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import Disponibilidade, ImagemProduto, Preco, Selo
from tests.fabricas import AGORA, produto


def _url_imagem(chave: str) -> str:
    return f"/imagens/{chave}"


class Catalogo:
    """Os quatro casos de uso sobre o mesmo banco em memória."""

    def __init__(self, banco: BancoEmMemoria) -> None:
        self.banco = banco
        uow = lambda: UnitOfWorkEmMemoria(banco)  # noqa: E731
        consultas = CatalogoPublicoEmMemoria(banco)
        self.buscar = BuscarCatalogo(uow, consultas, _url_imagem)
        self.obter = ObterProdutoPublico(uow, consultas, _url_imagem)
        self.relacionados = ListarRelacionados(uow, consultas, _url_imagem)
        self.destaques = ListarDestaques(uow, consultas, _url_imagem)

    def categoria(self, nome: str) -> Categoria:
        return self.banco.categorias[id_categoria_inicial(nome)]

    def semear(
        self,
        categoria: str,
        nome: str,
        horas: int = 0,
        sub: str | None = None,
        **extra: object,
    ) -> Produto:
        cat = self.categoria(categoria)
        item = produto(
            cat,
            nome,
            agora=AGORA + timedelta(hours=horas),
            subcategoria_id=id_subcategoria_inicial(categoria, sub) if sub else None,
            **extra,  # type: ignore[arg-type]
        )
        self.banco.semear_produtos(item)
        return item

    def nomes(self, consulta: ConsultaCatalogo) -> list[str]:
        return [p.nome for p in self.buscar.executar(consulta).itens]


@pytest.fixture
def cat() -> Catalogo:
    return Catalogo(BancoEmMemoria.com_taxonomia_inicial())


class TestBusca:
    def test_so_itens_a_venda(self, cat: Catalogo) -> None:
        cat.semear("Cães", "Visível")
        cat.semear("Cães", "Oculto", disponibilidade=Disponibilidade.SEM_ESTOQUE)
        pagina = cat.buscar.executar(ConsultaCatalogo())
        assert [p.nome for p in pagina.itens] == ["Visível"]
        assert pagina.total == 1

    def test_busca_parcial_sem_caixa_e_sem_acento_em_nome_e_descricao(self, cat: Catalogo) -> None:
        cat.semear("Cães", "Ração Premium")
        cat.semear("Cães", "Bifinho", descricao="Petisco sabor FRANGO.")
        cat.semear("Cães", "Coleira")
        assert cat.nomes(ConsultaCatalogo(termo="RACAO")) == ["Ração Premium"]
        assert cat.nomes(ConsultaCatalogo(termo="ração prem")) == ["Ração Premium"]
        assert cat.nomes(ConsultaCatalogo(termo="frango")) == ["Bifinho"]

    def test_termo_so_com_espacos_e_como_sem_busca(self, cat: Catalogo) -> None:
        cat.semear("Cães", "Item A")
        cat.semear("Gatos", "Item B")
        assert cat.buscar.executar(ConsultaCatalogo(termo="   ")).total == 2

    def test_curingas_sao_texto(self, cat: Catalogo) -> None:
        cat.semear("Cães", "Desconto 100% garantido")
        cat.semear("Cães", "Outro item")
        assert cat.nomes(ConsultaCatalogo(termo="100%")) == ["Desconto 100% garantido"]
        assert cat.nomes(ConsultaCatalogo(termo="%")) == ["Desconto 100% garantido"]
        assert cat.nomes(ConsultaCatalogo(termo="o_i")) == []

    def test_busca_combinada_com_categoria_e_subcategoria(self, cat: Catalogo) -> None:
        cat.semear("Cães", "Ração Premium", sub="Ração")
        cat.semear("Gatos", "Ração Gato", sub="Ração")
        cat.semear("Cães", "Ração Light", sub="Petiscos e Ossos")
        caes = id_categoria_inicial("Cães")
        racao_caes = id_subcategoria_inicial("Cães", "Ração")
        assert set(cat.nomes(ConsultaCatalogo(termo="racao", categoria_id=caes))) == {
            "Ração Premium",
            "Ração Light",
        }
        consulta = ConsultaCatalogo(termo="racao", categoria_id=caes, subcategoria_id=racao_caes)
        assert cat.nomes(consulta) == ["Ração Premium"]

    def test_subcategoria_inclui_ligacao_compartilhada_nos_dois_sentidos(
        self, cat: Catalogo
    ) -> None:
        """RN-12/RN-25: cadastrado uma vez, aparece nas subcategorias ligadas."""
        cat.semear("Cães", "Ração em Cães", sub="Ração")
        cat.semear("Rações", "Ração em Rações", sub="Ração para cães")
        cat.semear("Gatos", "Ração de gato", sub="Ração")
        secao = id_subcategoria_inicial("Rações", "Ração para cães")
        do_animal = id_subcategoria_inicial("Cães", "Ração")
        esperado = {"Ração em Cães", "Ração em Rações"}
        assert set(cat.nomes(ConsultaCatalogo(subcategoria_id=secao))) == esperado
        assert set(cat.nomes(ConsultaCatalogo(subcategoria_id=do_animal))) == esperado

    def test_categoria_inclui_produtos_das_subcategorias_ligadas(self, cat: Catalogo) -> None:
        cat.semear("Cães", "Ração em Cães", sub="Ração")
        cat.semear("Cães", "Coleira")
        cat.semear("Gatos", "Areia", sub="Areias e Banheiros")
        cat.semear("Peixes", "Aquário", sub="Aquários e Beteiras")
        racoes = id_categoria_inicial("Rações")
        assert cat.nomes(ConsultaCatalogo(categoria_id=racoes)) == ["Ração em Cães"]
        caes = id_categoria_inicial("Cães")
        assert set(cat.nomes(ConsultaCatalogo(categoria_id=caes))) == {"Ração em Cães", "Coleira"}

    def test_sem_ligacao_nao_infere_pelo_nome(self, cat: Catalogo) -> None:
        """RN-12: não se infere a seção pelo nome ou pela descrição."""
        cat.semear("Cães", "Ração para cães sem subcategoria")
        racoes = id_categoria_inicial("Rações")
        assert cat.nomes(ConsultaCatalogo(categoria_id=racoes)) == []

    def test_categoria_ou_subcategoria_inexistente_nao_classifica(self, cat: Catalogo) -> None:
        cat.semear("Cães", "Ração", sub="Ração")
        assert cat.buscar.executar(ConsultaCatalogo(categoria_id=uuid4())).total == 0
        assert cat.buscar.executar(ConsultaCatalogo(subcategoria_id=uuid4())).total == 0

    def test_mais_recentes_primeiro_e_12_por_pagina(self, cat: Catalogo) -> None:
        for i in range(13):
            cat.semear("Cães", f"P{i:02}", horas=i)
        primeira = cat.buscar.executar(ConsultaCatalogo())
        assert primeira.tamanho == 12 and primeira.total == 13 and primeira.total_paginas == 2
        assert [p.nome for p in primeira.itens] == [f"P{i:02}" for i in range(12, 0, -1)]
        segunda = cat.buscar.executar(ConsultaCatalogo(pagina=2))
        assert [p.nome for p in segunda.itens] == ["P00"]
        assert segunda.pagina == 2

    def test_pagina_alem_do_fim_vem_vazia_com_total(self, cat: Catalogo) -> None:
        cat.semear("Cães", "Único")
        pagina = cat.buscar.executar(ConsultaCatalogo(pagina=5))
        assert pagina.itens == [] and pagina.total == 1 and pagina.total_paginas == 1

    @pytest.mark.parametrize(
        ("ordem", "esperado"),
        [
            (OrdemCatalogo.RECENTES, ["Caro", "Barato", "Médio"]),
            (OrdemCatalogo.MENOR_PRECO, ["Barato", "Médio", "Caro"]),
            (OrdemCatalogo.MAIOR_PRECO, ["Caro", "Médio", "Barato"]),
            (OrdemCatalogo.NOME, ["Barato", "Caro", "Médio"]),
        ],
    )
    def test_ordenacoes(self, cat: Catalogo, ordem: OrdemCatalogo, esperado: list[str]) -> None:
        for nome, preco, horas in [
            ("Médio", "50.00", 0),
            ("Barato", "9.90", 1),
            ("Caro", "500.00", 2),
        ]:
            item = cat.semear("Cães", nome, horas=horas)
            cat.banco.produtos[item.id].preco = Preco(preco)
        assert cat.nomes(ConsultaCatalogo(ordem=ordem)) == esperado

    def test_nome_a_z_ignora_caixa_e_acento(self, cat: Catalogo) -> None:
        for nome in ["banho", "Água", "Escova", "ácaro"]:
            cat.semear("Cães", nome)
        assert cat.nomes(ConsultaCatalogo(ordem=OrdemCatalogo.NOME)) == [
            "ácaro",
            "Água",
            "banho",
            "Escova",
        ]

    def test_resumo_traz_nomes_da_classificacao_e_preco_exato(self, cat: Catalogo) -> None:
        item = cat.semear("Cães", "Ração", sub="Ração")
        cat.banco.produtos[item.id].preco = Preco("1299.90")
        cat.banco.produtos[item.id].selo = Selo("Promoção")
        resumo = cat.buscar.executar(ConsultaCatalogo()).itens[0]
        assert resumo.preco == "1299.90"
        assert (resumo.categoria.id, resumo.categoria.nome) == (
            id_categoria_inicial("Cães"),
            "Cães",
        )
        assert resumo.subcategoria is not None and resumo.subcategoria.nome == "Ração"
        assert resumo.selo == "Promoção"
        assert resumo.imagem_url == "https://exemplo.com/p.webp"

    def test_imagem_armazenada_vira_url_publica(self, cat: Catalogo) -> None:
        item = cat.semear("Cães", "Com arquivo")
        cat.banco.produtos[item.id].imagem = ImagemProduto.armazenada("produtos/abc.webp")
        assert cat.obter.executar(item.id).imagem_url == "/imagens/produtos/abc.webp"

    def test_banco_fora_do_ar_vira_servico_indisponivel(
        self, cat: Catalogo, caplog: pytest.LogCaptureFixture
    ) -> None:
        cat.banco.indisponivel = True
        with caplog.at_level(logging.ERROR), pytest.raises(ServicoIndisponivel):
            cat.buscar.executar(ConsultaCatalogo())
        registro = next(r for r in caplog.records if r.name.endswith("use_cases.catalogo"))
        assert registro.levelno == logging.ERROR and registro.exc_info is not None

    def test_caracteres_de_controle_saem_do_termo(self, cat: Catalogo) -> None:
        """``\\x00`` derruba o psycopg; controles não são texto de busca (revisão 15/12)."""
        cat.semear("Cães", "Ração Premium")
        cat.semear("Cães", "Coleira")
        assert cat.nomes(ConsultaCatalogo(termo="\x00ração\x1f\x7f")) == ["Ração Premium"]
        assert cat.buscar.executar(ConsultaCatalogo(termo="\x00\n\t")).total == 2


class TestProduto:
    def test_produto_a_venda_com_descricao(self, cat: Catalogo) -> None:
        item = cat.semear("Gatos", "Arranhador", descricao="Arranhador de sisal.")
        detalhe = cat.obter.executar(item.id)
        assert detalhe.descricao == "Arranhador de sisal."
        assert detalhe.categoria.nome == "Gatos" and detalhe.subcategoria is None

    def test_sem_estoque_e_inexistente_sao_iguais(self, cat: Catalogo) -> None:
        oculto = cat.semear("Cães", "Oculto", disponibilidade=Disponibilidade.SEM_ESTOQUE)
        for produto_id in (oculto.id, uuid4()):
            with pytest.raises(ItemNaoEncontrado):
                cat.obter.executar(produto_id)

    def test_falha_de_banco_nao_vira_nao_encontrado(self, cat: Catalogo) -> None:
        item = cat.semear("Cães", "Item")
        cat.banco.indisponivel = True
        with pytest.raises(ServicoIndisponivel):
            cat.obter.executar(item.id)


class TestRelacionados:
    def test_ate_4_da_mesma_categoria_sem_o_proprio_mais_recentes(self, cat: Catalogo) -> None:
        aberto = cat.semear("Cães", "Aberto", horas=10)
        for i in range(6):
            cat.semear("Cães", f"Cão {i}", horas=i)
        for i in range(3):
            cat.semear("Gatos", f"Gato {i}", horas=20 + i)
        cat.semear("Cães", "Sem estoque", horas=30, disponibilidade=Disponibilidade.SEM_ESTOQUE)
        nomes = [p.nome for p in cat.relacionados.executar(aberto.id)]
        assert nomes == ["Cão 5", "Cão 4", "Cão 3", "Cão 2"]

    def test_menos_de_4_nao_completa_com_outras_categorias(self, cat: Catalogo) -> None:
        aberto = cat.semear("Peixes", "Aquário")
        cat.semear("Peixes", "Filtro")
        cat.semear("Peixes", "Bomba")
        for i in range(4):
            cat.semear("Cães", f"Cão {i}")
        assert {p.nome for p in cat.relacionados.executar(aberto.id)} == {"Filtro", "Bomba"}

    def test_mesma_categoria_principal_nao_segue_ligacao(self, cat: Catalogo) -> None:
        """RN-29 fala de categoria principal: produto de Rações não entra em Cães."""
        aberto = cat.semear("Cães", "Ração em Cães", sub="Ração")
        cat.semear("Rações", "Ração em Rações", sub="Ração para cães")
        assert cat.relacionados.executar(aberto.id) == []

    def test_sem_outros_da_categoria_lista_vazia(self, cat: Catalogo) -> None:
        aberto = cat.semear("Pássaros", "Gaiola")
        assert cat.relacionados.executar(aberto.id) == []

    def test_produto_fora_do_catalogo_e_nao_encontrado(self, cat: Catalogo) -> None:
        oculto = cat.semear("Cães", "Oculto", disponibilidade=Disponibilidade.SEM_ESTOQUE)
        cat.semear("Cães", "Outro")
        with pytest.raises(ItemNaoEncontrado):
            cat.relacionados.executar(oculto.id)


class TestDestaques:
    def test_ate_4_a_venda_mais_recentes(self, cat: Catalogo) -> None:
        for i in range(6):
            cat.semear("Cães" if i % 2 else "Gatos", f"P{i}", horas=i)
        cat.semear("Cães", "Novo oculto", horas=99, disponibilidade=Disponibilidade.SEM_ESTOQUE)
        assert [p.nome for p in cat.destaques.executar()] == ["P5", "P4", "P3", "P2"]

    def test_catalogo_vazio(self, cat: Catalogo) -> None:
        assert cat.destaques.executar() == []

    def test_banco_fora_do_ar(self, cat: Catalogo) -> None:
        cat.banco.indisponivel = True
        with pytest.raises(ServicoIndisponivel):
            cat.destaques.executar()
