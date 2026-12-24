"""DTOs da API (contrato v0). Limites vêm do domínio, para tela e serviço usarem os mesmos."""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from dogmania.domain.auditoria import AcaoAuditoria, TipoItemAuditoria
from dogmania.domain.categoria import LIGACOES_MAX
from dogmania.domain.conta import Papel
from dogmania.domain.produto import FOTOS_EXTRAS_MAX
from dogmania.domain.valores import (
    DESCRICAO_MAX,
    NOME_CATEGORIA_MAX,
    NOME_PRODUTO_MAX,
    NOME_SUBCATEGORIA_MAX,
    SELO_MAX,
    URL_IMAGEM_MAX,
    Disponibilidade,
)

PRECO_PADRAO = r"^\d{1,6}(\.\d{1,2})?$"
Preco = Annotated[
    str,
    Field(
        pattern=PRECO_PADRAO,
        examples=["199.90"],
        description="Reais com ponto decimal, até 2 casas, de 0.01 a 500000.00 (RN-08).",
    ),
]


class Dto(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------- erros e saúde ----------


class ErroCampo(Dto):
    campo: str
    mensagem: str


class Erro(Dto):
    codigo: str = Field(examples=["dados_invalidos"])
    mensagem: str
    campos: list[ErroCampo] = Field(default_factory=list)


class Vivo(Dto):
    status: Literal["ok"]


class Prontidao(Dto):
    status: Literal["pronto", "indisponivel"]


# ---------- loja (RN-35) ----------


class Horario(Dto):
    dia: str
    abre: str
    fecha: str


class DadosLoja(Dto):
    nome: str
    endereco: str
    cidade: str
    uf: str
    cep: str
    telefones: list[str]
    whatsapp: str = Field(description="Só dígitos, para montar https://wa.me/<numero>.")
    link_whatsapp: str
    instagram: str
    link_instagram: str
    horarios: list[Horario]
    observacao_horarios: str | None


# ---------- catálogo público ----------


class CategoriaRef(Dto):
    id: UUID
    nome: str


class SubcategoriaPublica(Dto):
    id: UUID
    nome: str
    ligadas_ids: list[UUID] = Field(
        description=(
            "Subcategorias ligadas a esta (RN-12, ADR-005), nos dois sentidos: o produto "
            "cadastrado numa delas também aparece nas outras."
        )
    )


class CategoriaPublica(Dto):
    id: UUID
    nome: str
    subcategorias: list[SubcategoriaPublica]


class ProdutoResumo(Dto):
    id: UUID
    nome: str
    preco: Preco
    categoria: CategoriaRef
    subcategoria: CategoriaRef | None
    selo: str | None
    imagem_url: str = Field(
        description="Vazio quando a imagem guardada é inválida: exibir sem foto (ADR-008)."
    )


class ProdutoDetalhe(ProdutoResumo):
    descricao: str
    fotos_extras: list[str] = Field(
        description="Endereços das fotos além da principal, em ordem (RN-14, ADR-013)."
    )


class PaginaProdutosPublicos(Dto):
    itens: list[ProdutoResumo]
    total: int
    pagina: int
    tamanho: int
    total_paginas: int


# ---------- admin: sessão (F07) ----------


class LoginEntrada(Dto):
    email: str = Field(max_length=254)
    senha: str = Field(max_length=1024)


class SessaoAdmin(Dto):
    conta_id: UUID
    papel: Papel
    csrf_token: str = Field(description="Enviar no cabeçalho X-CSRF-Token das escritas.")
    expira_em: datetime


class RecuperacaoSenhaEntrada(Dto):
    email: str = Field(max_length=254)


class RedefinicaoSenhaEntrada(Dto):
    token: str = Field(max_length=512)
    nova_senha: str = Field(max_length=1024)


# ---------- admin: produtos ----------


class ImagemPorUrl(Dto):
    tipo: Literal["url"]
    url: str = Field(max_length=URL_IMAGEM_MAX)


class ImagemPorArquivo(Dto):
    tipo: Literal["arquivo"]
    chave: str = Field(max_length=255, description="Chave devolvida por POST /api/admin/imagens.")


ImagemEntrada = Annotated[ImagemPorUrl | ImagemPorArquivo, Field(discriminator="tipo")]


class ProdutoEntrada(Dto):
    nome: str = Field(max_length=NOME_PRODUTO_MAX)
    descricao: str = Field(max_length=DESCRICAO_MAX)
    preco: Preco
    categoria_id: UUID
    subcategoria_id: UUID | None = None
    selo: str | None = Field(default=None, max_length=SELO_MAX)
    imagem: ImagemEntrada
    disponibilidade: Disponibilidade = Disponibilidade.A_VENDA
    imagens_extras: list[ImagemEntrada] | None = Field(
        default=None,
        max_length=FOTOS_EXTRAS_MAX,
        description="As fotos além da principal, em ordem: substitui a lista inteira. "
        "Ausente ou nulo, a edição mantém as atuais (ADR-013).",
    )


class ProdutoAdmin(ProdutoDetalhe):
    disponibilidade: Disponibilidade
    subcategoria_legada: str | None
    imagem: ImagemEntrada
    imagens_extras: list[ImagemEntrada] = Field(
        description="Mesma ordem de fotos_extras, que traz vazio na foto inválida (ADR-013)."
    )
    criado_em: datetime
    atualizado_em: datetime


class ContagemProdutos(Dto):
    todos: int
    a_venda: int
    sem_estoque: int
    promocao: int = Field(description="Com selo de promoção (RN-13a), dentro da busca atual.")


class PaginaProdutosAdmin(Dto):
    itens: list[ProdutoAdmin]
    total: int
    pagina: int
    tamanho: int
    total_paginas: int
    contagem: ContagemProdutos


class FiltroDisponibilidade(StrEnum):
    TODOS = "todos"
    A_VENDA = "a_venda"
    SEM_ESTOQUE = "sem_estoque"


class DisponibilidadeEntrada(Dto):
    disponibilidade: Disponibilidade


class ImagemEnviada(Dto):
    chave: str
    url: str


# ---------- admin: categorias (F03) ----------


class CategoriaEntrada(Dto):
    nome: str = Field(max_length=NOME_CATEGORIA_MAX)


class SubcategoriaEntrada(Dto):
    nome: str = Field(max_length=NOME_SUBCATEGORIA_MAX)
    ligadas_ids: list[UUID] = Field(
        default_factory=list,
        max_length=LIGACOES_MAX,
        description="Conjunto completo das ligações (RN-12); no PUT substitui o anterior.",
    )


class SubcategoriaAdmin(SubcategoriaPublica):
    quantidade_produtos: int


class CategoriaAdmin(Dto):
    id: UUID
    nome: str
    ordem: int
    quantidade_produtos: int
    subcategorias: list[SubcategoriaAdmin]


# ---------- admin: auditoria (F14) ----------


class RegistroAuditoria(Dto):
    id: UUID
    ocorrido_em: datetime
    conta_papel: Papel
    acao: AcaoAuditoria
    tipo_item: TipoItemAuditoria
    item_id: UUID
    item_nome: str
    antes: dict[str, Any] | None
    depois: dict[str, Any] | None


class PaginaAuditoria(Dto):
    itens: list[RegistroAuditoria]
    total: int
    pagina: int
    tamanho: int
    total_paginas: int


# ---------- admin: alertas (F15) ----------


class EstadoMonitoramento(StrEnum):
    NORMAL = "normal"
    FALHA = "falha"
    REPOUSO = "repouso"
    DESCONHECIDO = "desconhecido"
    NAO_CONFIGURADO = "nao_configurado"
    INDISPONIVEL = "indisponivel"


class TipoEventoAlerta(StrEnum):
    FALHA = "falha"
    RECUPERACAO = "recuperacao"


class ComponenteMonitorado(StrEnum):
    SITE = "site"
    BANCO = "banco"
    BACKUP = "backup"


class EventoAlerta(Dto):
    id: UUID
    tipo: TipoEventoAlerta
    componente: ComponenteMonitorado
    ocorrido_em: datetime
    descricao: str
    email_enviado: bool


class PainelAlertas(Dto):
    estado: EstadoMonitoramento
    verificado_em: datetime | None
    eventos: list[EventoAlerta]
