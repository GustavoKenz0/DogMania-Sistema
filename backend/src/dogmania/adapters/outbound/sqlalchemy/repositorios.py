"""Repositórios SQL do Lote 0. Só consultas parametrizadas (SQLAlchemy Core)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any
from uuid import UUID

from sqlalchemy import Connection, Row, delete, func, insert, select, update

from dogmania.adapters.outbound.sqlalchemy import mapeamento as m
from dogmania.adapters.outbound.sqlalchemy.tabelas import (
    categorias,
    produtos,
    registros_auditoria,
    subcategorias,
)
from dogmania.application.ports.outbound.repositorios import (
    AuditoriaPort,
    CategoriaRepositoryPort,
    ProdutoRepositoryPort,
)
from dogmania.domain.auditoria import RegistroAuditoria
from dogmania.domain.categoria import Categoria
from dogmania.domain.produto import Produto
from dogmania.domain.valores import NomeCategoria


class CategoriaRepositorySql(CategoriaRepositoryPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def _montar(self, linhas_categoria: Sequence[Row[Any]]) -> list[Categoria]:
        if not linhas_categoria:
            return []
        ids = [linha.id for linha in linhas_categoria]
        subs = self._c.execute(
            select(subcategorias)
            .where(subcategorias.c.categoria_id.in_(ids))
            .order_by(subcategorias.c.ordem, subcategorias.c.nome)
        ).all()
        por_categoria: dict[UUID, list[Row[Any]]] = {i: [] for i in ids}
        for sub in subs:
            por_categoria[sub.categoria_id].append(sub)
        return [m.categoria_de(linha, por_categoria[linha.id]) for linha in linhas_categoria]

    def listar(self) -> list[Categoria]:
        linhas = self._c.execute(
            select(categorias).order_by(categorias.c.ordem, categorias.c.nome)
        ).all()
        return self._montar(linhas)

    def obter(self, categoria_id: UUID) -> Categoria | None:
        linhas = self._c.execute(select(categorias).where(categorias.c.id == categoria_id)).all()
        encontradas = self._montar(linhas)
        return encontradas[0] if encontradas else None

    def obter_por_nome(self, nome: NomeCategoria) -> Categoria | None:
        linhas = self._c.execute(
            select(categorias).where(func.lower(categorias.c.nome) == nome.valor.lower())
        ).all()
        encontradas = self._montar(linhas)
        return encontradas[0] if encontradas else None

    def adicionar(self, categoria: Categoria) -> None:
        self._c.execute(
            insert(categorias).values(
                id=categoria.id, nome=categoria.nome.valor, ordem=categoria.ordem
            )
        )
        self._gravar_subcategorias(categoria)

    def salvar(self, categoria: Categoria) -> None:
        self._c.execute(
            update(categorias)
            .where(categorias.c.id == categoria.id)
            .values(nome=categoria.nome.valor, ordem=categoria.ordem)
        )
        manter = [s.id for s in categoria.subcategorias]
        self._c.execute(
            delete(subcategorias).where(
                subcategorias.c.categoria_id == categoria.id, subcategorias.c.id.not_in(manter)
            )
        )
        self._gravar_subcategorias(categoria)

    def _gravar_subcategorias(self, categoria: Categoria) -> None:
        existentes = set(
            self._c.execute(
                select(subcategorias.c.id).where(subcategorias.c.categoria_id == categoria.id)
            ).scalars()
        )
        for sub in categoria.subcategorias:
            valores = m.subcategoria_para_linha(sub)
            if sub.id in existentes:
                self._c.execute(
                    update(subcategorias).where(subcategorias.c.id == sub.id).values(**valores)
                )
            else:
                self._c.execute(insert(subcategorias).values(**valores))

    def remover(self, categoria_id: UUID) -> None:
        self._c.execute(delete(categorias).where(categorias.c.id == categoria_id))


class ProdutoRepositorySql(ProdutoRepositoryPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def obter(self, produto_id: UUID) -> Produto | None:
        linha = self._c.execute(select(produtos).where(produtos.c.id == produto_id)).first()
        return m.produto_de(linha) if linha else None

    def obter_por_chave_idempotencia(self, chave: UUID) -> Produto | None:
        linha = self._c.execute(
            select(produtos).where(produtos.c.chave_idempotencia == chave)
        ).first()
        return m.produto_de(linha) if linha else None

    def adicionar(self, produto: Produto, chave_idempotencia: UUID | None = None) -> None:
        self._c.execute(
            insert(produtos).values(
                **m.produto_para_linha(produto), chave_idempotencia=chave_idempotencia
            )
        )

    def salvar(self, produto: Produto) -> None:
        self._c.execute(
            update(produtos)
            .where(produtos.c.id == produto.id)
            .values(**m.produto_para_linha(produto))
        )

    def remover(self, produto_id: UUID) -> None:
        self._c.execute(delete(produtos).where(produtos.c.id == produto_id))

    def contar_por_categoria(self, categoria_id: UUID) -> int:
        return int(
            self._c.execute(
                select(func.count()).where(produtos.c.categoria_id == categoria_id)
            ).scalar_one()
        )

    def contar_por_subcategoria(self, subcategoria_id: UUID) -> int:
        return int(
            self._c.execute(
                select(func.count()).where(produtos.c.subcategoria_id == subcategoria_id)
            ).scalar_one()
        )


class AuditoriaSql(AuditoriaPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def registrar(self, registro: RegistroAuditoria) -> None:
        self._c.execute(insert(registros_auditoria).values(**m.auditoria_para_linha(registro)))
