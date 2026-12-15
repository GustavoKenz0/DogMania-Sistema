from __future__ import annotations

import unicodedata
from collections.abc import Iterable
from datetime import datetime
from uuid import UUID

from dogmania.adapters.outbound.memoria.banco import BancoEmMemoria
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


class CatalogoPublicoEmMemoria(CatalogoPublicoPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def _a_venda(self) -> list[Produto]:
        self._banco.verificar_disponivel()
        return [p for p in self._banco.produtos.values() if p.esta_a_venda]

    def _subcategorias_equivalentes(self, subcategoria_id: UUID) -> set[UUID]:
        """A subcategoria escolhida e aquela a que ela se associa (RN-12, RN-25)."""
        ids = {subcategoria_id}
        for categoria in self._banco.categorias.values():
            sub = categoria.subcategoria(subcategoria_id)
            if sub and sub.associada_a_id:
                ids.add(sub.associada_a_id)
        return ids

    def _associadas_da_categoria(self, categoria_id: UUID) -> set[UUID]:
        categoria = self._banco.categorias.get(categoria_id)
        if categoria is None:
            return set()
        return {s.associada_a_id for s in categoria.subcategorias if s.associada_a_id}

    def _combina(self, produto: Produto, filtro: FiltroCatalogo) -> bool:
        if filtro.termo:
            termo = normalizar(filtro.termo.strip())
            texto = normalizar(f"{produto.nome.valor} {produto.descricao.valor}")
            if termo not in texto:
                return False
        if filtro.subcategoria_id is not None:
            return produto.subcategoria_id in self._subcategorias_equivalentes(
                filtro.subcategoria_id
            )
        if filtro.categoria_id is not None:
            return produto.categoria_id == filtro.categoria_id or (
                produto.subcategoria_id in self._associadas_da_categoria(filtro.categoria_id)
            )
        return True

    def buscar(self, filtro: FiltroCatalogo) -> Pagina[Produto]:
        encontrados = [p for p in self._a_venda() if self._combina(p, filtro)]
        return _paginar(sorted(encontrados, key=lambda p: normalizar(p.nome.valor)), filtro.pagina)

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
        categoria = self._banco.categorias.get(produto.categoria_id)
        alvo = f"{produto.nome.valor} {categoria.nome.valor if categoria else ''}"
        return normalizar(termo.strip()) in normalizar(alvo)

    def listar(self, filtro: FiltroProdutosAdmin) -> ResultadoProdutosAdmin:
        self._banco.verificar_disponivel()
        por_termo = [
            p for p in self._banco.produtos.values() if self._combina_termo(p, filtro.termo)
        ]
        a_venda = sum(1 for p in por_termo if p.disponibilidade is Disponibilidade.A_VENDA)
        filtrados = [
            p
            for p in por_termo
            if filtro.disponibilidade is None or p.disponibilidade is filtro.disponibilidade
        ]
        return ResultadoProdutosAdmin(
            pagina=_paginar(_mais_recentes(filtrados), filtro.pagina),
            contagem=ContagemProdutos(
                todos=len(por_termo), a_venda=a_venda, sem_estoque=len(por_termo) - a_venda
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
        encontrados = [r for r in self._banco.auditoria if self._combina(r, filtro)]
        encontrados.sort(key=lambda r: r.ocorrido_em, reverse=True)
        return _paginar(encontrados, filtro.pagina)

    def expurgar_anteriores_a(self, limite: datetime) -> int:
        antes = len(self._banco.auditoria)
        self._banco.auditoria = [r for r in self._banco.auditoria if r.ocorrido_em >= limite]
        return antes - len(self._banco.auditoria)
