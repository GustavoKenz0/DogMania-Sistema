"""F09 e F10 no PostgreSQL: idempotência simultânea, última gravação e transação (ADR-008)."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from sqlalchemy import Engine, text

from dogmania.adapters.outbound.memoria import ArmazenamentoImagemEmMemoria, RelogioFixo
from dogmania.adapters.outbound.sqlalchemy.catalogo import CatalogoPublicoSql
from dogmania.adapters.outbound.sqlalchemy.repositorios import AuditoriaSql
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.inbound.produtos import EntradaImagem, EntradaProduto
from dogmania.application.use_cases.produtos import GerirProdutos
from dogmania.domain.erros import ValorInvalido
from dogmania.domain.taxonomia_inicial import id_categoria_inicial
from dogmania.domain.valores import Disponibilidade
from tests.fabricas import ADMIN, AGORA, produto

CAES = id_categoria_inicial("Cães")
GATOS = id_categoria_inicial("Gatos")
ENTRADA = EntradaProduto(
    nome="Ração Premium",
    descricao="Saco de 15 kg.",
    preco="1.00",
    categoria_id=CAES,
    subcategoria_id=None,
    selo=None,
    imagem=EntradaImagem(url="https://cdn.exemplo.com/racao.jpg"),
    disponibilidade=Disponibilidade.A_VENDA,
)
SIMULTANEOS = 8


@pytest.fixture
def gerir(banco_limpo: Engine) -> GerirProdutos:
    return GerirProdutos(
        FabricaUnitOfWorkSql(banco_limpo), ArmazenamentoImagemEmMemoria(), RelogioFixo(AGORA)
    )


def _contar(motor: Engine, tabela: str) -> int:
    with motor.connect() as conn:
        return int(conn.execute(text(f"select count(*) from {tabela}")).scalar_one())  # noqa: S608


def test_envios_simultaneos_com_a_mesma_chave(gerir: GerirProdutos, banco_limpo: Engine) -> None:
    for rodada in range(1, 6):
        chave, largada = uuid4(), Barrier(SIMULTANEOS, timeout=30)

        def enviar(_: int, chave: UUID = chave, largada: Barrier = largada) -> UUID:
            largada.wait()
            return gerir.cadastrar(ADMIN, chave, ENTRADA).id

        with ThreadPoolExecutor(SIMULTANEOS) as grupo:
            ids = set(grupo.map(enviar, range(SIMULTANEOS)))
        assert len(ids) == 1
        assert _contar(banco_limpo, "produtos") == rodada
        assert _contar(banco_limpo, "registros_auditoria") == rodada


def test_edicoes_simultaneas_formam_uma_corrente(gerir: GerirProdutos, banco_limpo: Engine) -> None:
    """RN-45: o "antes" de cada registro é o "depois" do anterior, e vale o último."""
    item = gerir.cadastrar(ADMIN, uuid4(), ENTRADA).id
    largada = Barrier(SIMULTANEOS, timeout=30)

    def editar(n: int) -> None:
        largada.wait()
        gerir.editar(ADMIN, item, replace(ENTRADA, preco=f"{n + 2}.00"))

    with ThreadPoolExecutor(SIMULTANEOS) as grupo:
        list(grupo.map(editar, range(SIMULTANEOS)))
    with banco_limpo.connect() as conn:
        pares = conn.execute(
            text(
                "select antes->>'preco', depois->>'preco' from registros_auditoria"
                " where acao = 'edicao'"
            )
        ).all()
    seguinte = {antes: depois for antes, depois in pares}
    assert len(pares) == len(seguinte) == SIMULTANEOS
    preco = "1.00"
    for _ in range(SIMULTANEOS):
        preco = seguinte[preco]
    assert gerir.obter(item).preco == preco


def test_auditoria_falha_desfaz_o_produto(
    gerir: GerirProdutos, banco_limpo: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    chave = uuid4()

    def falhar(*_: object) -> None:
        raise ConnectionError("queda no meio da transação")

    with monkeypatch.context() as m:
        m.setattr(AuditoriaSql, "registrar", falhar)
        with pytest.raises(ServicoIndisponivel):
            gerir.cadastrar(ADMIN, chave, ENTRADA)
    assert _contar(banco_limpo, "produtos") == 0
    item = gerir.cadastrar(ADMIN, chave, ENTRADA)
    with monkeypatch.context() as m:
        m.setattr(AuditoriaSql, "registrar", falhar)
        with pytest.raises(ServicoIndisponivel):
            gerir.editar(ADMIN, item.id, replace(ENTRADA, preco="9.00"))
    assert gerir.obter(item.id).preco == "1.00"


def test_edicao_grava_todos_os_campos(gerir: GerirProdutos, banco_limpo: Engine) -> None:
    criado = gerir.cadastrar(ADMIN, uuid4(), ENTRADA)
    novo = EntradaProduto(
        nome="Areia Sanitária",
        descricao="Pacote de 4 kg.",
        preco="29.90",
        categoria_id=GATOS,
        subcategoria_id=None,
        selo="Novo",
        imagem=EntradaImagem(url="https://cdn.exemplo.com/areia.jpg"),
        disponibilidade=Disponibilidade.SEM_ESTOQUE,
    )
    gerir.editar(ADMIN, criado.id, novo)
    lido = gerir.obter(criado.id)
    assert (lido.nome, lido.descricao, lido.preco, lido.selo) == (
        "Areia Sanitária",
        "Pacote de 4 kg.",
        "29.90",
        "Novo",
    )
    assert (lido.categoria.id, lido.imagem.url) == (GATOS, "https://cdn.exemplo.com/areia.jpg")
    assert lido.disponibilidade is Disponibilidade.SEM_ESTOQUE


def test_legada_preservada_no_banco(gerir: GerirProdutos, banco_limpo: Engine) -> None:
    item = gerir.cadastrar(ADMIN, uuid4(), ENTRADA).id
    with banco_limpo.begin() as conn:
        conn.execute(text("update produtos set subcategoria_legada = 'Rações Antigas'"))
    assert gerir.editar(ADMIN, item, ENTRADA).subcategoria_legada == "Rações Antigas"
    assert gerir.obter(item).subcategoria_legada == "Rações Antigas"


def test_categoria_excluida_no_meio_do_cadastro(banco_limpo: Engine) -> None:
    """A FK recusa; a tela recebe o campo, e não "serviço indisponível"."""
    uow = FabricaUnitOfWorkSql(banco_limpo)
    with uow() as u:
        caes = u.categorias.obter(CAES)
    assert caes is not None
    caes.id = uuid4()
    with pytest.raises(ValorInvalido) as erro, uow() as u:
        u.produtos.adicionar(produto(caes), uuid4())
    assert erro.value.campo == "categoria_id"


def test_subcategoria_excluida_no_meio_da_edicao(gerir: GerirProdutos, banco_limpo: Engine) -> None:
    criado = gerir.cadastrar(ADMIN, uuid4(), ENTRADA)
    with pytest.raises(ValorInvalido) as erro, FabricaUnitOfWorkSql(banco_limpo)() as u:
        item = u.produtos.obter_para_edicao(criado.id)
        assert item is not None
        item.subcategoria_id = uuid4()
        u.produtos.salvar(item)
    assert erro.value.campo == "subcategoria_id"


def test_imagem_invalida_guardada_nao_derruba_o_catalogo(
    gerir: GerirProdutos, banco_limpo: Engine
) -> None:
    item = gerir.cadastrar(ADMIN, uuid4(), ENTRADA).id
    with banco_limpo.begin() as conn:
        conn.execute(text("update produtos set imagem_url = 'javascript:alert(1)'"))
    [lido] = CatalogoPublicoSql(banco_limpo).destaques()
    assert not lido.imagem.valida
    assert gerir.obter(item).imagem_url == ""
