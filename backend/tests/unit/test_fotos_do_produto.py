"""RN-14 — até 6 fotos por produto (ADR-013)."""

from __future__ import annotations

from dataclasses import replace
from uuid import uuid4

import pytest

from dogmania.adapters.outbound.memoria import (
    ArmazenamentoImagemEmMemoria,
    BancoEmMemoria,
    RelogioFixo,
    UnitOfWorkEmMemoria,
)
from dogmania.application.ports.inbound.produtos import EntradaImagem, EntradaProduto
from dogmania.application.ports.outbound.servicos import FormatoImagem
from dogmania.application.use_cases.produtos import GerirProdutos
from dogmania.domain.erros import DadosInvalidos
from dogmania.domain.taxonomia_inicial import id_categoria_inicial
from dogmania.domain.valores import Disponibilidade
from tests.fabricas import ADMIN, AGORA


def url(n: int) -> EntradaImagem:
    return EntradaImagem(url=f"https://cdn.exemplo.com/{n}.jpg")


ENTRADA = EntradaProduto(
    nome="Ração Premium",
    descricao="Saco de 15 kg.",
    preco="199.90",
    categoria_id=id_categoria_inicial("Cães"),
    subcategoria_id=None,
    selo=None,
    imagem=url(1),
    disponibilidade=Disponibilidade.A_VENDA,
)


@pytest.fixture
def banco() -> BancoEmMemoria:
    return BancoEmMemoria.com_taxonomia_inicial()


@pytest.fixture
def imagens() -> ArmazenamentoImagemEmMemoria:
    return ArmazenamentoImagemEmMemoria()


@pytest.fixture
def gerir(banco: BancoEmMemoria, imagens: ArmazenamentoImagemEmMemoria) -> GerirProdutos:
    return GerirProdutos(lambda: UnitOfWorkEmMemoria(banco), imagens, RelogioFixo(AGORA))


def erros(gerir: GerirProdutos, entrada: EntradaProduto) -> dict[str, str]:
    with pytest.raises(DadosInvalidos) as erro:
        gerir.cadastrar(ADMIN, uuid4(), entrada)
    return {e.campo: e.mensagem for e in erro.value.erros}


def test_seis_fotos_na_ordem_e_no_historico(
    gerir: GerirProdutos, banco: BancoEmMemoria, imagens: ArmazenamentoImagemEmMemoria
) -> None:
    chave = imagens.salvar(b"webp", FormatoImagem.WEBP)
    extras = (url(2), EntradaImagem(chave=chave), url(4), url(5), url(6))
    vista = gerir.cadastrar(ADMIN, uuid4(), replace(ENTRADA, imagens_extras=extras))
    assert vista.imagens_extras == extras
    assert vista.fotos_extras[:2] == (url(2).url, f"/imagens/{chave}")
    assert gerir.obter(vista.id) == vista
    [registro] = banco.auditoria
    assert registro.depois is not None
    assert registro.depois["fotos_extras"][:2] == [url(2).url, chave]


def test_sem_extras_continua_como_antes(gerir: GerirProdutos) -> None:
    assert gerir.cadastrar(ADMIN, uuid4(), ENTRADA).imagens_extras == ()


def test_setima_foto_e_recusada(gerir: GerirProdutos) -> None:
    seis = tuple(url(n) for n in range(2, 8))
    assert erros(gerir, replace(ENTRADA, imagens_extras=seis)) == {
        "imagens_extras": "o produto pode ter no máximo 6 fotos."
    }


@pytest.mark.parametrize("extras", [(url(1),), (url(2), url(2))], ids=["principal", "extras"])
def test_foto_repetida_e_recusada(gerir: GerirProdutos, extras: tuple[EntradaImagem, ...]) -> None:
    assert (
        "mais de uma vez" in erros(gerir, replace(ENTRADA, imagens_extras=extras))["imagens_extras"]
    )


@pytest.mark.parametrize(
    "ruim",
    [
        EntradaImagem(url="http://exemplo.com/a.png"),
        EntradaImagem(chave="produtos/nao-existe.webp"),
    ],
    ids=["sem-https", "sem-arquivo"],
)
def test_erro_diz_qual_foto(gerir: GerirProdutos, ruim: EntradaImagem) -> None:
    achados = erros(gerir, replace(ENTRADA, imagens_extras=(url(2), ruim)))
    assert achados["imagens_extras"].startswith("foto 3: ")


def test_trocar_a_principal_e_excluir_sem_conferir_de_novo(
    gerir: GerirProdutos, imagens: ArmazenamentoImagemEmMemoria
) -> None:
    """As fotos que o produto já tem mudam de lugar mesmo com o armazenamento fora do ar."""
    a, b = (EntradaImagem(chave=imagens.salvar(d, FormatoImagem.WEBP)) for d in (b"a", b"b"))
    criado = gerir.cadastrar(ADMIN, uuid4(), replace(ENTRADA, imagem=a, imagens_extras=(b, url(3))))
    imagens.arquivos.clear()
    vista = gerir.editar(ADMIN, criado.id, replace(ENTRADA, imagem=b, imagens_extras=(a,)))
    assert (vista.imagem, vista.imagens_extras) == (b, (a,))
