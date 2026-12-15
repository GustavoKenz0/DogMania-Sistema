from __future__ import annotations

import copy
from datetime import datetime
from uuid import UUID

from dogmania.adapters.outbound.memoria.banco import BancoEmMemoria, RecuperacaoEmMemoria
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
from dogmania.domain.conta import ContaAdmin, EmailConta
from dogmania.domain.produto import Produto
from dogmania.domain.valores import NomeCategoria


class CategoriaRepositoryEmMemoria(CategoriaRepositoryPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def listar(self) -> list[Categoria]:
        self._banco.verificar_disponivel()
        return sorted(self._banco.categorias.values(), key=lambda c: c.ordem)

    def obter(self, categoria_id: UUID) -> Categoria | None:
        self._banco.verificar_disponivel()
        return self._banco.categorias.get(categoria_id)

    def obter_por_nome(self, nome: NomeCategoria) -> Categoria | None:
        return next((c for c in self.listar() if c.nome.chave == nome.chave), None)

    def adicionar(self, categoria: Categoria) -> None:
        self._banco.categorias[categoria.id] = categoria

    def salvar(self, categoria: Categoria) -> None:
        self._banco.categorias[categoria.id] = categoria

    def remover(self, categoria_id: UUID) -> None:
        self._banco.categorias.pop(categoria_id, None)


class ProdutoRepositoryEmMemoria(ProdutoRepositoryPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def obter(self, produto_id: UUID) -> Produto | None:
        self._banco.verificar_disponivel()
        return self._banco.produtos.get(produto_id)

    def obter_por_chave_idempotencia(self, chave: UUID) -> Produto | None:
        produto_id = self._banco.chaves_idempotencia.get(chave)
        return self.obter(produto_id) if produto_id else None

    def adicionar(self, produto: Produto, chave_idempotencia: UUID | None = None) -> None:
        self._banco.produtos[produto.id] = produto
        if chave_idempotencia is not None:
            self._banco.chaves_idempotencia[chave_idempotencia] = produto.id

    def salvar(self, produto: Produto) -> None:
        self._banco.produtos[produto.id] = produto

    def remover(self, produto_id: UUID) -> None:
        self._banco.produtos.pop(produto_id, None)

    def contar_por_categoria(self, categoria_id: UUID) -> int:
        return sum(1 for p in self._banco.produtos.values() if p.categoria_id == categoria_id)

    def contar_por_subcategoria(self, subcategoria_id: UUID) -> int:
        return sum(1 for p in self._banco.produtos.values() if p.subcategoria_id == subcategoria_id)


class AuditoriaEmMemoria(AuditoriaPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def registrar(self, registro: RegistroAuditoria) -> None:
        self._banco.auditoria.append(copy.deepcopy(registro))


class ContaAdminRepositoryEmMemoria(ContaAdminRepositoryPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def obter(self, conta_id: UUID) -> ContaAdmin | None:
        self._banco.verificar_disponivel()
        return self._banco.contas.get(conta_id)

    def obter_por_email(self, email: EmailConta) -> ContaAdmin | None:
        self._banco.verificar_disponivel()
        return next((c for c in self._banco.contas.values() if c.email == email), None)

    def adicionar(self, conta: ContaAdmin) -> None:
        self._banco.verificar_disponivel()
        self._banco.contas[conta.id] = conta

    def salvar(self, conta: ContaAdmin) -> None:
        self._banco.verificar_disponivel()
        self._banco.contas[conta.id] = conta


class RecuperacaoSenhaEmMemoria(RecuperacaoSenhaRepositoryPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def registrar(
        self, conta_id: UUID, token_hash: str, criada_em: datetime, expira_em: datetime
    ) -> None:
        self._banco.verificar_disponivel()
        for aberta in self._banco.recuperacoes.values():
            if aberta.conta_id == conta_id and aberta.usada_em is None:
                aberta.usada_em = criada_em
        self._banco.recuperacoes[token_hash] = RecuperacaoEmMemoria(conta_id, expira_em)

    def consumir(self, token_hash: str, agora: datetime) -> UUID | None:
        self._banco.verificar_disponivel()
        link = self._banco.recuperacoes.get(token_hash)
        if link is None or link.usada_em is not None or agora >= link.expira_em:
            return None
        link.usada_em = agora
        return link.conta_id
