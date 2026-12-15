"""Repositórios SQL do Lote 0. Só consultas parametrizadas (SQLAlchemy Core)."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import Connection, Row, delete, func, insert, select, update

from dogmania.adapters.outbound.sqlalchemy import mapeamento as m
from dogmania.adapters.outbound.sqlalchemy.tabelas import (
    categorias,
    contas_admin,
    produtos,
    recuperacoes_senha,
    registros_auditoria,
    subcategorias,
)
from dogmania.application.ports.outbound.acesso import (
    ContaAdminRepositoryPort,
    RecuperacaoSenhaRepositoryPort,
)
from dogmania.application.ports.outbound.repositorios import (
    AuditoriaPort,
    CategoriaRepositoryPort,
    ProdutoRepositoryPort,
)
from dogmania.domain.auditoria import RegistroAuditoria
from dogmania.domain.categoria import Categoria
from dogmania.domain.conta import ContaAdmin, EmailConta, Papel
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


def _conta_de(linha: Row[Any]) -> ContaAdmin:
    return ContaAdmin(
        id=linha.id,
        email=EmailConta(linha.email),
        senha_hash=linha.senha_hash,
        papel=Papel(linha.papel),
        ativa=linha.ativa,
    )


class ContaAdminRepositorySql(ContaAdminRepositoryPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def obter(self, conta_id: UUID) -> ContaAdmin | None:
        linha = self._c.execute(select(contas_admin).where(contas_admin.c.id == conta_id)).first()
        return _conta_de(linha) if linha else None

    def obter_por_email(self, email: EmailConta) -> ContaAdmin | None:
        linha = self._c.execute(
            select(contas_admin).where(func.lower(contas_admin.c.email) == email.valor)
        ).first()
        return _conta_de(linha) if linha else None

    def adicionar(self, conta: ContaAdmin) -> None:
        self._c.execute(
            insert(contas_admin).values(
                id=conta.id,
                email=conta.email.valor,
                senha_hash=conta.senha_hash,
                papel=conta.papel.value,
                ativa=conta.ativa,
            )
        )

    def salvar(self, conta: ContaAdmin) -> None:
        self._c.execute(
            update(contas_admin)
            .where(contas_admin.c.id == conta.id)
            .values(senha_hash=conta.senha_hash, papel=conta.papel.value, ativa=conta.ativa)
        )


class RecuperacaoSenhaSql(RecuperacaoSenhaRepositoryPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def registrar(
        self, conta_id: UUID, token_hash: str, criada_em: datetime, expira_em: datetime
    ) -> None:
        self._c.execute(
            update(recuperacoes_senha)
            .where(
                recuperacoes_senha.c.conta_id == conta_id,
                recuperacoes_senha.c.usada_em.is_(None),
            )
            .values(usada_em=criada_em)
        )
        self._c.execute(
            insert(recuperacoes_senha).values(
                id=uuid4(),
                conta_id=conta_id,
                token_hash=token_hash,
                criada_em=criada_em,
                expira_em=expira_em,
            )
        )

    def consumir(self, token_hash: str, agora: datetime) -> UUID | None:
        """Um único UPDATE condicional: dois usos simultâneos do link não passam os dois."""
        conta_id: UUID | None = self._c.execute(
            update(recuperacoes_senha)
            .where(
                recuperacoes_senha.c.token_hash == token_hash,
                recuperacoes_senha.c.usada_em.is_(None),
                recuperacoes_senha.c.expira_em > agora,
            )
            .values(usada_em=agora)
            .returning(recuperacoes_senha.c.conta_id)
        ).scalar_one_or_none()
        return conta_id
