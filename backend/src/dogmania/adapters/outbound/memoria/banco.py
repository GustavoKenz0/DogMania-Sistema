"""Estado compartilhado dos adaptadores em memória (faz o papel do banco nos testes)."""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from datetime import datetime
from uuid import UUID

from dogmania.adapters.outbound.memoria.monitoramento import MonitoramentoEmMemoria
from dogmania.domain.auditoria import RegistroAuditoria
from dogmania.domain.categoria import Categoria
from dogmania.domain.conta import ContaAdmin
from dogmania.domain.produto import Produto
from dogmania.domain.taxonomia_inicial import montar_categorias_iniciais


@dataclass
class RecuperacaoEmMemoria:
    conta_id: UUID
    expira_em: datetime
    usada_em: datetime | None = None


@dataclass
class BancoEmMemoria:
    categorias: dict[UUID, Categoria] = field(default_factory=dict)
    produtos: dict[UUID, Produto] = field(default_factory=dict)
    chaves_idempotencia: dict[UUID, UUID] = field(default_factory=dict)
    auditoria: list[RegistroAuditoria] = field(default_factory=list)
    contas: dict[UUID, ContaAdmin] = field(default_factory=dict)
    # Chave: hash do token do link (o token em claro nunca é guardado).
    recuperacoes: dict[str, RecuperacaoEmMemoria] = field(default_factory=dict)
    # Alertas (F15): fora da unidade de trabalho, como no PostgreSQL (o worker grava sozinho).
    monitoramento: MonitoramentoEmMemoria = field(default_factory=MonitoramentoEmMemoria)
    falhar_proximo_commit: bool = False
    indisponivel: bool = False

    @classmethod
    def com_taxonomia_inicial(cls) -> BancoEmMemoria:
        banco = cls()
        for categoria in montar_categorias_iniciais():
            banco.categorias[categoria.id] = categoria
        return banco

    def semear_produtos(self, *produtos: Produto) -> None:
        for produto in produtos:
            self.produtos[produto.id] = copy.deepcopy(produto)

    def copia(self) -> BancoEmMemoria:
        return copy.deepcopy(self)

    def substituir_por(self, outro: BancoEmMemoria) -> None:
        self.categorias = outro.categorias
        self.produtos = outro.produtos
        self.chaves_idempotencia = outro.chaves_idempotencia
        self.auditoria = outro.auditoria
        self.contas = outro.contas
        self.recuperacoes = outro.recuperacoes

    def verificar_disponivel(self) -> None:
        if self.indisponivel:
            raise ConnectionError("banco em memória marcado como indisponível")
