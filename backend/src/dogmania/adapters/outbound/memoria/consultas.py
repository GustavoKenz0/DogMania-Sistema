from __future__ import annotations

import unicodedata
from collections.abc import Callable, Iterable
from datetime import datetime
from typing import Any
from uuid import UUID

from dogmania.adapters.outbound.memoria.banco import BancoEmMemoria
from dogmania.application.catalogo_tipos import OrdemCatalogo
from dogmania.application.ports.outbound.consultas import (
    CatalogoPublicoPort,
    ConsultaAuditoriaPort,
    ConsultaProdutosAdminPort,
    ContagemProdutos,
    FiltroAuditoria,
    FiltroCatalogo,
    FiltroProdutosAdmin,
    ResultadoProdutosAdmin,
)
from dogmania.application.ports.outbound.paginacao import Pagina, PedidoPagina
from dogmania.domain.auditoria import RegistroAuditoria
from dogmania.domain.produto import Produto
from dogmania.domain.valores import Disponibilidade


def normalizar(texto: str) -> str:
    """Sem caixa e sem acento, como o ``unaccent`` + ``lower`` do PostgreSQL."""
    decomposto = unicodedata.normalize("NFKD", texto.casefold())
    return "".join(c for c in decomposto if not unicodedata.combining(c))


def _paginar[T](itens: list[T], pedido: PedidoPagina) -> Pagina[T]:
    fatia = itens[pedido.deslocamento : pedido.deslocamento + pedido.tamanho]
    return Pagina(itens=fatia, total=len(itens), pedido=pedido)


def _mais_recentes(produtos: Iterable[Produto]) -> list[Produto]:
    return sorted(produtos, key=lambda p: (p.criado_em, str(p.id)), reverse=True)


def _chave_de_ordem(ordem: OrdemCatalogo) -> Callable[[Produto], tuple[Any, ...]]:
    """Mesma ordem do SQL (ADR-004, 2.3); o id desempata para a paginação ser estável."""
    if ordem is OrdemCatalogo.MENOR_PRECO:
        return lambda p: (p.preco.valor, -p.criado_em.timestamp(), str(p.id))
    if ordem is OrdemCatalogo.MAIOR_PRECO:
        return lambda p: (-p.preco.valor, -p.criado_em.timestamp(), str(p.id))
    if ordem is OrdemCatalogo.NOME:
        return lambda p: (normalizar(p.nome.valor), str(p.id))
    return lambda p: (-p.criado_em.timestamp(), str(p.id))


class CatalogoPublicoEmMemoria(CatalogoPublicoPort):
    """Dublê fiel do ``CatalogoPublicoSql``: só À venda; ligações da RN-12 já vêm no filtro."""

    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def _a_venda(self) -> list[Produto]:
        self._banco.verificar_disponivel()
        return [p for p in self._banco.produtos.values() if p.esta_a_venda]

    @staticmethod
    def _combina(produto: Produto, filtro: FiltroCatalogo) -> bool:
        termo = normalizar(filtro.termo.strip()) if filtro.termo else ""
        if termo and termo not in normalizar(f"{produto.nome.valor} {produto.descricao.valor}"):
            return False
        if filtro.categoria_id is not None and not (
            produto.categoria_id == filtro.categoria_id
            or produto.subcategoria_id in filtro.subcategorias_da_categoria
        ):
            return False
        if filtro.promocao and not (produto.selo and produto.selo.em_promocao):
            return False
        return filtro.subcategorias is None or produto.subcategoria_id in filtro.subcategorias

    def buscar(self, filtro: FiltroCatalogo) -> Pagina[Produto]:
        encontrados = [p for p in self._a_venda() if self._combina(p, filtro)]
        return _paginar(sorted(encontrados, key=_chave_de_ordem(filtro.ordem)), filtro.pagina)

    def obter_a_venda(self, produto_id: UUID) -> Produto | None:
        return next((p for p in self._a_venda() if p.id == produto_id), None)

    def relacionados(self, produto: Produto, limite: int = 4) -> list[Produto]:
        mesmos = [
            p
            for p in self._a_venda()
            if p.categoria_id == produto.categoria_id and p.id != produto.id
        ]
        return _mais_recentes(mesmos)[:limite]

    def destaques(self, limite: int = 4) -> list[Produto]:
        return _mais_recentes(self._a_venda())[:limite]


class ConsultaProdutosAdminEmMemoria(ConsultaProdutosAdminPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def _combina_termo(self, produto: Produto, termo: str | None) -> bool:
        if not termo:
            return True
        # RN-36: o termo cabe no nome **ou** na categoria, sem atravessar de um para o outro.
        categoria = self._banco.categorias.get(produto.categoria_id)
        alvo = normalizar(termo.strip())
        return alvo in normalizar(produto.nome.valor) or (
            categoria is not None and alvo in normalizar(categoria.nome.valor)
        )

    def listar(self, filtro: FiltroProdutosAdmin) -> ResultadoProdutosAdmin:
        self._banco.verificar_disponivel()
        por_termo = [
            p for p in self._banco.produtos.values() if self._combina_termo(p, filtro.termo)
        ]
        a_venda = sum(1 for p in por_termo if p.disponibilidade is Disponibilidade.A_VENDA)
        promocao = sum(1 for p in por_termo if p.selo and p.selo.em_promocao)
        filtrados = [
            p
            for p in por_termo
            if (filtro.disponibilidade is None or p.disponibilidade is filtro.disponibilidade)
            and (not filtro.promocao or (p.selo is not None and p.selo.em_promocao))
        ]
        return ResultadoProdutosAdmin(
            pagina=_paginar(_mais_recentes(filtrados), filtro.pagina),
            contagem=ContagemProdutos(
                todos=len(por_termo),
                a_venda=a_venda,
                sem_estoque=len(por_termo) - a_venda,
                promocao=promocao,
            ),
        )


class ConsultaAuditoriaEmMemoria(ConsultaAuditoriaPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def _combina(self, registro: RegistroAuditoria, filtro: FiltroAuditoria) -> bool:
        return (
            (filtro.inicio is None or registro.ocorrido_em >= filtro.inicio)
            and (filtro.fim is None or registro.ocorrido_em <= filtro.fim)
            and (filtro.acao is None or registro.acao is filtro.acao)
            and (filtro.tipo_item is None or registro.tipo_item is filtro.tipo_item)
            and (filtro.item_id is None or registro.item_id == filtro.item_id)
        )

    def consultar(self, filtro: FiltroAuditoria) -> Pagina[RegistroAuditoria]:
        self._banco.verificar_disponivel()
        encontrados = [r for r in self._banco.auditoria if self._combina(r, filtro)]
        # O id desempata, como no PostgreSQL (paginação estável).
        encontrados.sort(key=lambda r: (r.ocorrido_em, str(r.id)), reverse=True)
        return _paginar(encontrados, filtro.pagina)

    def expurgar_anteriores_a(self, limite: datetime) -> int:
        self._banco.verificar_disponivel()
        antes = len(self._banco.auditoria)
        self._banco.auditoria = [r for r in self._banco.auditoria if r.ocorrido_em >= limite]
        return antes - len(self._banco.auditoria)
