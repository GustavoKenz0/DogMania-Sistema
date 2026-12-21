"""Portas de entrada do cadastro, da edição e do envio de imagem (F09, F10, F13 · ADR-008)."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from dogmania.application.ports.inbound.catalogo import Referencia
from dogmania.domain.conta import AdminAutenticado
from dogmania.domain.valores import Disponibilidade

TAMANHO_MAXIMO_IMAGEM = 5 * 1024 * 1024  # RN-14


@dataclass(frozen=True, slots=True)
class EntradaImagem:
    """Endereço HTTPS **ou** chave devolvida pelo envio (RN-14)."""

    url: str | None = None
    chave: str | None = None


@dataclass(frozen=True, slots=True)
class EntradaProduto:
    """Dados como a tela enviou; quem valida é o domínio."""

    nome: str
    descricao: str
    preco: str
    categoria_id: UUID
    subcategoria_id: UUID | None
    selo: str | None
    imagem: EntradaImagem
    disponibilidade: Disponibilidade


@dataclass(frozen=True, slots=True)
class ProdutoVista:
    """Produto como o painel o vê. ``imagem`` é o valor guardado; ``imagem_url`` é o endereço
    para exibir, vazio quando o valor guardado é inválido (ADR-008 2.1)."""

    id: UUID
    nome: str
    descricao: str
    preco: str
    categoria: Referencia
    subcategoria: Referencia | None
    subcategoria_legada: str | None
    selo: str | None
    imagem: EntradaImagem
    imagem_url: str
    disponibilidade: Disponibilidade
    criado_em: datetime
    atualizado_em: datetime


@dataclass(frozen=True, slots=True)
class ImagemGuardada:
    chave: str
    url: str


class GerirProdutosPort(ABC):
    """Toda escrita grava a auditoria na mesma transação (RN-38, RNF-20)."""

    @abstractmethod
    def obter(self, produto_id: UUID) -> ProdutoVista: ...

    @abstractmethod
    def cadastrar(
        self, admin: AdminAutenticado, chave_idempotencia: UUID, entrada: EntradaProduto
    ) -> ProdutoVista:
        """RNF-21: a mesma chave devolve o mesmo produto, também em envios simultâneos."""

    @abstractmethod
    def editar(
        self, admin: AdminAutenticado, produto_id: UUID, entrada: EntradaProduto
    ) -> ProdutoVista:
        """RN-45: vale a última gravação; cada uma tem o seu registro."""


class EnviarImagemPort(ABC):
    @abstractmethod
    def executar(self, admin: AdminAutenticado, conteudo: bytes) -> ImagemGuardada:
        """Confere pelo conteúdo, regrava em WebP e guarda. O original é descartado."""
