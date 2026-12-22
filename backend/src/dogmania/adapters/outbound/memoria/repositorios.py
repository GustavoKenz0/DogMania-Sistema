from __future__ import annotations

import copy
from collections import Counter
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
    ContagemProdutos,
    ProdutoRepositoryPort,
)
from dogmania.domain.auditoria import RegistroAuditoria
from dogmania.domain.categoria import Categoria, Subcategoria
from dogmania.domain.conta import ContaAdmin, EmailConta
from dogmania.domain.produto import Produto
from dogmania.domain.valores import NomeCategoria


class CategoriaRepositoryEmMemoria(CategoriaRepositoryPort):
    """Mesmo comportamento do SQL: leitura devolve cópia, ``salvar`` não apaga subcategoria e
    as ligações se comportam como a tabela de pares (simétricas, com cascata)."""

    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def listar(self) -> list[Categoria]:
        self._banco.verificar_disponivel()
        return [
            copy.deepcopy(c) for c in sorted(self._banco.categorias.values(), key=lambda c: c.ordem)
        ]

    def obter(self, categoria_id: UUID) -> Categoria | None:
        self._banco.verificar_disponivel()
        categoria = self._banco.categorias.get(categoria_id)
        return copy.deepcopy(categoria) if categoria else None

    def obter_por_nome(self, nome: NomeCategoria) -> Categoria | None:
        return next((c for c in self.listar() if c.nome.chave == nome.chave), None)

    def adicionar(self, categoria: Categoria) -> None:
        self._banco.categorias[categoria.id] = copy.deepcopy(categoria)
        self._espelhar_ligacoes(categoria)

    def salvar(self, categoria: Categoria) -> None:
        gravada = copy.deepcopy(categoria)
        anterior = self._banco.categorias.get(categoria.id)
        if anterior is not None:
            presentes = {s.id for s in gravada.subcategorias}
            gravada.subcategorias.extend(s for s in anterior.subcategorias if s.id not in presentes)
        self._banco.categorias[categoria.id] = gravada
        self._espelhar_ligacoes(categoria)

    def remover_subcategoria(self, subcategoria_id: UUID) -> None:
        for categoria in self._banco.categorias.values():
            categoria.subcategorias = [
                s for s in categoria.subcategorias if s.id != subcategoria_id
            ]
        self._desfazer_ligacoes_orfas()

    def remover(self, categoria_id: UUID) -> None:
        self._banco.categorias.pop(categoria_id, None)
        self._desfazer_ligacoes_orfas()

    def bloquear_para_escrita(self) -> None:
        """Sem concorrência em memória: a UnitOfWork já publica tudo de uma vez."""

    def _todas(self) -> list[Subcategoria]:
        return [s for c in self._banco.categorias.values() for s in c.subcategorias]

    def _espelhar_ligacoes(self, categoria: Categoria) -> None:
        """Como a tabela de pares: o que vale para as subcategorias do objeto vale nas duas
        pontas (ligação nova aparece na outra; ligação ausente some da outra)."""
        desejadas = {s.id: set(s.ligadas_ids) for s in categoria.subcategorias}
        for sub in self._todas():
            if sub.id in desejadas:
                continue
            for dono, ligadas in desejadas.items():
                if sub.id in ligadas:
                    sub.ligadas_ids.add(dono)
                else:
                    sub.ligadas_ids.discard(dono)
        self._desfazer_ligacoes_orfas()

    def _desfazer_ligacoes_orfas(self) -> None:
        """Como o ON DELETE CASCADE do banco: subcategoria removida sai das ligações (ADR-005)."""
        subs = self._todas()
        existentes = {s.id for s in subs}
        for sub in subs:
            sub.ligadas_ids &= existentes


class ProdutoRepositoryEmMemoria(ProdutoRepositoryPort):
    def __init__(self, banco: BancoEmMemoria) -> None:
        self._banco = banco

    def obter(self, produto_id: UUID) -> Produto | None:
        self._banco.verificar_disponivel()
        return self._banco.produtos.get(produto_id)

    def obter_para_edicao(self, produto_id: UUID) -> Produto | None:
        return self.obter(produto_id)

    def obter_por_chave_idempotencia(self, chave: UUID) -> Produto | None:
        produto_id = self._banco.chaves_idempotencia.get(chave)
        return self.obter(produto_id) if produto_id else None

    def adicionar(self, produto: Produto, chave_idempotencia: UUID | None = None) -> bool:
        if chave_idempotencia is not None:
            if chave_idempotencia in self._banco.chaves_idempotencia:
                return False
            self._banco.chaves_idempotencia[chave_idempotencia] = produto.id
        self._banco.produtos[produto.id] = produto
        return True

    def salvar(self, produto: Produto) -> None:
        self._banco.produtos[produto.id] = produto

    def remover(self, produto_id: UUID) -> None:
        self._banco.produtos.pop(produto_id, None)

    def contar_por_categoria(self, categoria_id: UUID) -> int:
        return sum(1 for p in self._banco.produtos.values() if p.categoria_id == categoria_id)

    def contar_por_subcategoria(self, subcategoria_id: UUID) -> int:
        return sum(1 for p in self._banco.produtos.values() if p.subcategoria_id == subcategoria_id)

    def contar_por_classificacao(self) -> ContagemProdutos:
        itens = self._banco.produtos.values()
        return ContagemProdutos(
            por_categoria=Counter(p.categoria_id for p in itens),
            por_subcategoria=Counter(p.subcategoria_id for p in itens if p.subcategoria_id),
        )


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
