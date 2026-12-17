"""Rotas administrativas. Todas passam por ``require_admin``; escritas também por CSRF."""

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, UploadFile, status

from dogmania.adapters.inbound.http.dependencias import (
    AdminDep,
    ContainerDep,
    EscritaAdmin,
    nao_implementado,
    require_admin,
)
from dogmania.adapters.inbound.http.esquemas import (
    CategoriaAdmin,
    CategoriaEntrada,
    DisponibilidadeEntrada,
    Erro,
    FiltroDisponibilidade,
    ImagemEnviada,
    PaginaAuditoria,
    PaginaProdutosAdmin,
    PainelAlertas,
    ProdutoAdmin,
    ProdutoEntrada,
    SubcategoriaAdmin,
    SubcategoriaEntrada,
)
from dogmania.application.ports.inbound.categorias import CategoriaVista, SubcategoriaVista
from dogmania.application.ports.outbound.paginacao import (
    TAMANHO_PAGINA_MAXIMO,
    TAMANHO_PAGINA_PADRAO,
)
from dogmania.domain.auditoria import AcaoAuditoria, TipoItemAuditoria

_RESPOSTAS_ADMIN: dict[int | str, dict[str, Any]] = {
    401: {"model": Erro, "description": "Sem sessão válida ou conta inativa"},
    403: {"model": Erro, "description": "Token CSRF ausente ou inválido (escritas)"},
    422: {"model": Erro, "description": "Dados inválidos, com o campo de cada problema"},
}
_404: dict[int | str, dict[str, Any]] = {404: {"model": Erro, "description": "Item não encontrado"}}
_409: dict[int | str, dict[str, Any]] = {
    409: {"model": Erro, "description": "Conflito com regra de negócio"}
}

rotas = APIRouter(
    prefix="/api/admin", dependencies=[Depends(require_admin)], responses=_RESPOSTAS_ADMIN
)
Pagina = Annotated[int, Query(ge=1)]
Tamanho = Annotated[int, Query(ge=1, le=TAMANHO_PAGINA_MAXIMO)]


# ---------- produtos: F08 e F11/F12 (Lote 2A), F09/F10/F13 (Lote 2B) ----------


@rotas.get(
    "/produtos",
    response_model=PaginaProdutosAdmin,
    tags=["admin-produtos"],
    summary="Lista com busca por nome/categoria, filtro e contagens (F08 · Lote 2A)",
)
def listar_produtos(
    busca: Annotated[str | None, Query(max_length=100)] = None,
    disponibilidade: FiltroDisponibilidade = FiltroDisponibilidade.TODOS,
    promocao: Annotated[
        bool, Query(description='true = aba Em promoção: selo com "promo" (RN-13a, ADR-007)')
    ] = False,
    pagina: Pagina = 1,
    tamanho: Tamanho = TAMANHO_PAGINA_PADRAO,
) -> PaginaProdutosAdmin:
    raise nao_implementado("2A")


@rotas.post(
    "/produtos",
    response_model=ProdutoAdmin,
    status_code=status.HTTP_201_CREATED,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    responses=_409,
    summary="Cadastrar produto; a mesma Idempotency-Key devolve o mesmo (F09 · Lote 2B)",
)
def cadastrar_produto(
    entrada: ProdutoEntrada,
    idempotency_key: Annotated[UUID, Header(alias="Idempotency-Key")],
) -> ProdutoAdmin:
    raise nao_implementado("2B")


@rotas.get(
    "/produtos/{produto_id}",
    response_model=ProdutoAdmin,
    responses=_404,
    tags=["admin-produtos"],
    summary="Dados atuais para edição (F10 · Lote 2B)",
)
def obter_produto_admin(produto_id: UUID) -> ProdutoAdmin:
    raise nao_implementado("2B")


@rotas.put(
    "/produtos/{produto_id}",
    response_model=ProdutoAdmin,
    responses=_404,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    summary="Editar produto; subcategoria legada é preservada (F10 · Lote 2B)",
)
def editar_produto(produto_id: UUID, entrada: ProdutoEntrada) -> ProdutoAdmin:
    raise nao_implementado("2B")


@rotas.put(
    "/produtos/{produto_id}/disponibilidade",
    response_model=ProdutoAdmin,
    responses=_404,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    summary="À venda / Sem estoque, sem apagar (F11 · Lote 2A)",
)
def alterar_disponibilidade(produto_id: UUID, entrada: DisponibilidadeEntrada) -> ProdutoAdmin:
    raise nao_implementado("2A")


@rotas.delete(
    "/produtos/{produto_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_404,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    summary="Exclusão definitiva (RN-17 · F12 · Lote 2A)",
)
def excluir_produto(produto_id: UUID) -> None:
    raise nao_implementado("2A")


@rotas.post(
    "/imagens",
    response_model=ImagemEnviada,
    status_code=status.HTTP_201_CREATED,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    responses={413: {"model": Erro, "description": "Arquivo acima de 5 MB"}},
    summary="Envio de JPG/PNG/WebP até 5 MB, regravado em WebP (F13 · Lote 2B)",
)
def enviar_imagem(arquivo: UploadFile) -> ImagemEnviada:
    raise nao_implementado("2B")


# ---------- categorias: F03 (Lote 1C · ADR-005) ----------


def _sub_admin(vista: SubcategoriaVista) -> SubcategoriaAdmin:
    return SubcategoriaAdmin(
        id=vista.id,
        nome=vista.nome,
        ligadas_ids=list(vista.ligadas_ids),
        quantidade_produtos=vista.quantidade_produtos,
    )


def _categoria_admin(vista: CategoriaVista) -> CategoriaAdmin:
    return CategoriaAdmin(
        id=vista.id,
        nome=vista.nome,
        ordem=vista.ordem,
        quantidade_produtos=vista.quantidade_produtos,
        subcategorias=[_sub_admin(s) for s in vista.subcategorias],
    )


@rotas.get(
    "/categorias",
    response_model=list[CategoriaAdmin],
    tags=["admin-categorias"],
    summary="Categorias com quantidade de produtos (F03 · Lote 1C)",
)
def listar_categorias_admin(container: ContainerDep) -> list[CategoriaAdmin]:
    return [_categoria_admin(v) for v in container.gerir_categorias.listar()]


@rotas.post(
    "/categorias",
    response_model=CategoriaAdmin,
    status_code=status.HTTP_201_CREATED,
    dependencies=[EscritaAdmin],
    tags=["admin-categorias"],
    responses=_409,
    summary="Criar categoria: nome único e diferente de Todos (RN-10 · Lote 1C)",
)
def criar_categoria(
    entrada: CategoriaEntrada, container: ContainerDep, admin: AdminDep
) -> CategoriaAdmin:
    return _categoria_admin(container.gerir_categorias.criar_categoria(admin, entrada.nome))


@rotas.put(
    "/categorias/{categoria_id}",
    response_model=CategoriaAdmin,
    dependencies=[EscritaAdmin],
    tags=["admin-categorias"],
    responses={**_404, **_409},
    summary="Renomear categoria (RN-10 · Lote 1C)",
)
def renomear_categoria(
    categoria_id: UUID, entrada: CategoriaEntrada, container: ContainerDep, admin: AdminDep
) -> CategoriaAdmin:
    vista = container.gerir_categorias.renomear_categoria(admin, categoria_id, entrada.nome)
    return _categoria_admin(vista)


@rotas.delete(
    "/categorias/{categoria_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[EscritaAdmin],
    tags=["admin-categorias"],
    responses={**_404, **_409},
    summary="Excluir só sem produtos; 409 informa quantos (RN-10 · Lote 1C)",
)
def excluir_categoria(categoria_id: UUID, container: ContainerDep, admin: AdminDep) -> None:
    container.gerir_categorias.excluir_categoria(admin, categoria_id)


@rotas.post(
    "/categorias/{categoria_id}/subcategorias",
    response_model=SubcategoriaAdmin,
    status_code=status.HTTP_201_CREATED,
    dependencies=[EscritaAdmin],
    tags=["admin-categorias"],
    responses={**_404, **_409},
    summary="Criar subcategoria, com ligações opcionais (RN-12 · Lote 1C)",
)
def criar_subcategoria(
    categoria_id: UUID, entrada: SubcategoriaEntrada, container: ContainerDep, admin: AdminDep
) -> SubcategoriaAdmin:
    vista = container.gerir_categorias.criar_subcategoria(
        admin, categoria_id, entrada.nome, entrada.ligadas_ids
    )
    return _sub_admin(vista)


@rotas.put(
    "/categorias/{categoria_id}/subcategorias/{subcategoria_id}",
    response_model=SubcategoriaAdmin,
    dependencies=[EscritaAdmin],
    tags=["admin-categorias"],
    responses={**_404, **_409},
    summary="Editar subcategoria; ligadas_ids substitui as ligações (RN-12 · Lote 1C)",
)
def editar_subcategoria(
    categoria_id: UUID,
    subcategoria_id: UUID,
    entrada: SubcategoriaEntrada,
    container: ContainerDep,
    admin: AdminDep,
) -> SubcategoriaAdmin:
    vista = container.gerir_categorias.editar_subcategoria(
        admin, categoria_id, subcategoria_id, entrada.nome, entrada.ligadas_ids
    )
    return _sub_admin(vista)


@rotas.delete(
    "/categorias/{categoria_id}/subcategorias/{subcategoria_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[EscritaAdmin],
    tags=["admin-categorias"],
    responses={**_404, **_409},
    summary="Excluir subcategoria sem produtos; desfaz as ligações (RN-10, RN-12 · Lote 1C)",
)
def excluir_subcategoria(
    categoria_id: UUID, subcategoria_id: UUID, container: ContainerDep, admin: AdminDep
) -> None:
    container.gerir_categorias.excluir_subcategoria(admin, categoria_id, subcategoria_id)


# ---------- auditoria (F14 · Lote 2C) e alertas (F15 · Lote 3) ----------


@rotas.get(
    "/auditoria",
    response_model=PaginaAuditoria,
    tags=["admin-operacao"],
    summary="Histórico de alterações dos últimos 14 dias (RN-38 · Lote 2C)",
)
def consultar_auditoria(
    inicio: datetime | None = None,
    fim: datetime | None = None,
    acao: AcaoAuditoria | None = None,
    tipo_item: TipoItemAuditoria | None = None,
    item_id: UUID | None = None,
    pagina: Pagina = 1,
    tamanho: Tamanho = TAMANHO_PAGINA_PADRAO,
) -> PaginaAuditoria:
    raise nao_implementado("2C")


@rotas.get(
    "/alertas",
    response_model=PainelAlertas,
    tags=["admin-operacao"],
    summary="Estado do monitoramento e eventos de falha/recuperação (RN-40 · Lote 3)",
)
def painel_alertas() -> PainelAlertas:
    raise nao_implementado("3")
