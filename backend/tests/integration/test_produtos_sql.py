"""F09 e F10 no PostgreSQL: idempotência simultânea, última gravação e transação (ADR-008)."""

from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

from dogmania.adapters.outbound.memoria import ArmazenamentoImagemEmMemoria, RelogioFixo
from dogmania.adapters.outbound.sqlalchemy.catalogo import CatalogoPublicoSql
from dogmania.adapters.outbound.sqlalchemy.repositorios import AuditoriaSql
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.inbound.produtos import EntradaImagem, EntradaProduto
from dogmania.application.ports.outbound.servicos import FormatoImagem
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


def test_fotos_extras_no_banco(gerir: GerirProdutos, banco_limpo: Engine) -> None:
    """ADR-013: ordem preservada, edição substitui a lista e o banco recusa a sétima foto."""
    extras = tuple(EntradaImagem(url=f"https://cdn.exemplo.com/{n}.jpg") for n in range(2, 7))
    item = gerir.cadastrar(ADMIN, uuid4(), replace(ENTRADA, imagens_extras=extras)).id
    assert gerir.obter(item).imagens_extras == extras
    [lido] = CatalogoPublicoSql(banco_limpo).destaques()
    assert [i.url for i in lido.imagens_extras] == [e.url for e in extras]
    gerir.editar(ADMIN, item, replace(ENTRADA, imagens_extras=extras[:0:-1]))
    assert gerir.obter(item).imagens_extras == extras[:0:-1]
    with pytest.raises(IntegrityError), banco_limpo.begin() as conn:
        conn.execute(text("update produtos set imagens_extras = '[1,2,3,4,5,6]'"))


def test_extra_por_arquivo_e_lista_de_fotos_do_backup(banco_limpo: Engine) -> None:
    """A foto enviada volta inteira do JSONB, e a consulta do backup não esquece nenhuma."""
    fotos = ArmazenamentoImagemEmMemoria()
    gerir = GerirProdutos(FabricaUnitOfWorkSql(banco_limpo), fotos, RelogioFixo(AGORA))
    a, b, c = (fotos.salvar(conteudo, FormatoImagem.WEBP) for conteudo in (b"a", b"b", b"c"))
    url = EntradaImagem(url="https://cdn.exemplo.com/x.jpg")
    extras = (EntradaImagem(chave=b), url)
    item = gerir.cadastrar(
        ADMIN, uuid4(), replace(ENTRADA, imagem=EntradaImagem(chave=a), imagens_extras=extras)
    ).id
    assert gerir.obter(item).imagens_extras == extras
    gerir.cadastrar(
        ADMIN,
        uuid4(),
        replace(ENTRADA, imagens_extras=(EntradaImagem(chave=c), EntradaImagem(chave=a))),
    )
    script = (Path(__file__).parents[3] / "deploy/backup/nuvem.sh").read_text(encoding="utf-8")
    achado = re.search(r'^CHAVES="(.+)"$', script, re.MULTILINE)
    assert achado
    with banco_limpo.begin() as conn:
        assert sorted(conn.exec_driver_sql(achado[1]).scalars()) == sorted([a, b, c])
        conn.execute(text("""update produtos set imagens_extras = '["x"]'"""))
    lidos = CatalogoPublicoSql(banco_limpo).destaques()
    assert [i.valida for p in lidos for i in p.imagens_extras] == [False, False]


def test_codigo_anterior_grava_com_a_coluna_nova(banco_limpo: Engine) -> None:
    """A migração 0007 roda antes da publicação: um INSERT sem a coluna continua valendo."""
    with banco_limpo.begin() as conn:
        extras = conn.execute(
            text(
                "insert into produtos (id, nome, descricao, preco, categoria_id, imagem_url,"
                " disponibilidade, criado_em, atualizado_em) values (gen_random_uuid(), 'Antigo',"
                " 'x', 1, :c, 'https://e.com/a.png', 'a_venda', now(), now())"
                " returning imagens_extras"
            ),
            {"c": CAES},
        ).scalar_one()
    assert extras == []
