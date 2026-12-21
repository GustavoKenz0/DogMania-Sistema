"""Catálogo público: busca, produto, relacionados e destaques (F04, F05, RN-30). ADR-004.

As ligações da RN-12 são resolvidas aqui, só por ``domain.classificacao``, e chegam ao
adaptador como conjuntos de ids. Falha de infraestrutura vira ``CatalogoIndisponivel``: nunca
parece lista vazia nem "produto não encontrado" (RF-CLI-09, F17).
"""

from __future__ import annotations

import logging
import unicodedata
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from uuid import UUID

from dogmania.application.erros import CatalogoIndisponivel
from dogmania.application.ports.inbound.catalogo import (
    BuscarCatalogoPort,
    ConsultaCatalogo,
    ListarDestaquesPort,
    ListarRelacionadosPort,
    ObterProdutoPublicoPort,
    PaginaCatalogo,
    ProdutoPublico,
    Referencia,
)
from dogmania.application.ports.outbound.consultas import CatalogoPublicoPort, FiltroCatalogo
from dogmania.application.ports.outbound.paginacao import PedidoPagina
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort
from dogmania.application.use_cases.comum import endereco_da_imagem
from dogmania.domain.categoria import Categoria
from dogmania.domain.classificacao import (
    subcategorias_equivalentes,
    subcategorias_ligadas_a_categoria,
)
from dogmania.domain.erros import ItemNaoEncontrado
from dogmania.domain.produto import Produto

log = logging.getLogger(__name__)

LIMITE_RELACIONADOS = 4  # RN-29
LIMITE_DESTAQUES = 4  # RN-30

UowFactory = Callable[[], UnitOfWorkPort]
UrlImagem = Callable[[str], str]


@contextmanager
def _infraestrutura(operacao: str) -> Iterator[None]:
    try:
        yield
    except ItemNaoEncontrado:
        raise
    except Exception as erro:
        # Nível error com rastro: um defeito não pode se esconder como "banco fora do ar".
        log.error("catálogo: falha em %s", operacao, exc_info=True)
        raise CatalogoIndisponivel from erro


class _Vitrine:
    """Base comum: lê a taxonomia atual e monta o ``ProdutoPublico`` com os nomes vigentes."""

    def __init__(
        self, uow_factory: UowFactory, catalogo: CatalogoPublicoPort, url_imagem: UrlImagem
    ) -> None:
        self._uow_factory = uow_factory
        self._catalogo = catalogo
        self._url_imagem = url_imagem

    def _categorias(self) -> list[Categoria]:
        with self._uow_factory() as uow:
            return uow.categorias.listar()

    def _publico(self, produto: Produto, categorias: list[Categoria]) -> ProdutoPublico | None:
        categoria = next((c for c in categorias if c.id == produto.categoria_id), None)
        if categoria is None:  # a FK impede; sem categoria o item não é exibível
            return None
        sub = (
            categoria.subcategoria(produto.subcategoria_id)
            if produto.subcategoria_id is not None
            else None
        )
        imagem_url = endereco_da_imagem(produto.imagem, self._url_imagem)
        if not imagem_url:
            log.warning("catálogo: produto %s com imagem inválida, exibido sem foto", produto.id)
        return ProdutoPublico(
            id=produto.id,
            nome=produto.nome.valor,
            descricao=produto.descricao.valor,
            preco=str(produto.preco),
            categoria=Referencia(categoria.id, categoria.nome.valor),
            subcategoria=Referencia(sub.id, sub.nome.valor) if sub else None,
            selo=produto.selo.valor if produto.selo else None,
            imagem_url=imagem_url,
        )

    def _publicos(
        self, produtos: list[Produto], categorias: list[Categoria]
    ) -> list[ProdutoPublico]:
        montados = (self._publico(p, categorias) for p in produtos)
        return [p for p in montados if p is not None]

    def _a_venda(self, produto_id: UUID) -> Produto:
        produto = self._catalogo.obter_a_venda(produto_id)
        if produto is None:
            raise ItemNaoEncontrado("produto")
        return produto


def termo_de_busca(texto: str | None) -> str | None:
    """Sem caracteres de controle (``\\x00`` derruba o driver) e sem espaços nas pontas."""
    limpo = "".join(c for c in (texto or "") if unicodedata.category(c) != "Cc")
    return limpo.strip() or None


def filtro_do_catalogo(consulta: ConsultaCatalogo, categorias: list[Categoria]) -> FiltroCatalogo:
    """Traduz o pedido do visitante para a porta, resolvendo a RN-12 (RN-25, RN-26)."""
    termo = termo_de_busca(consulta.termo)
    categoria_id = consulta.categoria_id
    ligadas = (
        frozenset(subcategorias_ligadas_a_categoria(categorias, categoria_id))
        if categoria_id is not None
        else frozenset()
    )
    subcategorias = (
        frozenset(subcategorias_equivalentes(categorias, consulta.subcategoria_id))
        if consulta.subcategoria_id is not None
        else None
    )
    return FiltroCatalogo(
        termo=termo,
        categoria_id=categoria_id,
        subcategorias_da_categoria=ligadas,
        subcategorias=subcategorias,
        promocao=consulta.promocao,
        ordem=consulta.ordem,
        pagina=PedidoPagina(pagina=consulta.pagina, tamanho=consulta.tamanho),
    )


class BuscarCatalogo(_Vitrine, BuscarCatalogoPort):
    def executar(self, consulta: ConsultaCatalogo) -> PaginaCatalogo:
        with _infraestrutura("busca"):
            categorias = self._categorias()
            pagina = self._catalogo.buscar(filtro_do_catalogo(consulta, categorias))
            return PaginaCatalogo(
                itens=self._publicos(pagina.itens, categorias),
                total=pagina.total,
                pagina=pagina.pedido.pagina,
                tamanho=pagina.pedido.tamanho,
                total_paginas=pagina.total_paginas,
            )


class ObterProdutoPublico(_Vitrine, ObterProdutoPublicoPort):
    def executar(self, produto_id: UUID) -> ProdutoPublico:
        with _infraestrutura("produto"):
            produto = self._a_venda(produto_id)
            publico = self._publico(produto, self._categorias())
        if publico is None:
            raise ItemNaoEncontrado("produto")
        return publico


class ListarRelacionados(_Vitrine, ListarRelacionadosPort):
    def executar(self, produto_id: UUID) -> list[ProdutoPublico]:
        with _infraestrutura("relacionados"):
            produto = self._a_venda(produto_id)
            relacionados = self._catalogo.relacionados(produto, LIMITE_RELACIONADOS)
            return self._publicos(relacionados, self._categorias())


class ListarDestaques(_Vitrine, ListarDestaquesPort):
    def executar(self) -> list[ProdutoPublico]:
        with _infraestrutura("destaques"):
            destaques = self._catalogo.destaques(LIMITE_DESTAQUES)
            return self._publicos(destaques, self._categorias())
