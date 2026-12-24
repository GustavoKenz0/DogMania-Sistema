"""Portas de entrada dos produtos do painel: lista (F08), cadastro e edição (F09, F10),
disponibilidade (F11), exclusão (F12) e envio de imagem (F13). Decisões: ADR-007 e ADR-008."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from dogmania.application.ports.inbound.catalogo import Referencia
from dogmania.application.ports.outbound.paginacao import TAMANHO_PAGINA_PADRAO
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
    # ``None`` = quem chama não conhece o campo: a edição mantém as fotos atuais (ADR-013 2.2).
    imagens_extras: tuple[EntradaImagem, ...] | None = None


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
    # ADR-013: valores guardados e endereços para exibir, na mesma ordem.
    imagens_extras: tuple[EntradaImagem, ...] = ()
    fotos_extras: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class ConsultaProdutosAdmin:
    """RN-36: nome ou categoria; ``disponibilidade`` ``None`` = Todos; aba Em promoção (RN-13a)."""

    termo: str | None = None
    disponibilidade: Disponibilidade | None = None
    promocao: bool = False
    pagina: int = 1
    tamanho: int = TAMANHO_PAGINA_PADRAO


@dataclass(frozen=True, slots=True)
class ContagemVista:
    """Quantos produtos cabem na busca atual, ignorando filtro e aba (tech-lead, 16/12/2026)."""

    todos: int
    a_venda: int
    sem_estoque: int
    promocao: int


@dataclass(frozen=True, slots=True)
class PaginaProdutosVista:
    itens: list[ProdutoVista]
    total: int
    pagina: int
    tamanho: int
    total_paginas: int
    contagem: ContagemVista


class ListarProdutosAdminPort(ABC):
    @abstractmethod
    def executar(self, consulta: ConsultaProdutosAdmin) -> PaginaProdutosVista:
        """Só leitura (RN-36). Mais recentes primeiro, com o id desempatando."""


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

    @abstractmethod
    def alterar_disponibilidade(
        self, admin: AdminAutenticado, produto_id: UUID, disponibilidade: Disponibilidade
    ) -> ProdutoVista:
        """RN-19/RN-20. O mesmo estado de novo devolve o produto sem gravar nem auditar."""

    @abstractmethod
    def excluir(self, admin: AdminAutenticado, produto_id: UUID) -> None:
        """RN-17: definitiva. A auditoria guarda os valores de antes (RN-38)."""


class EnviarImagemPort(ABC):
    @abstractmethod
    def executar(self, admin: AdminAutenticado, conteudo: bytes) -> ImagemGuardada:
        """Confere pelo conteúdo, regrava em WebP e guarda. O original é descartado."""
