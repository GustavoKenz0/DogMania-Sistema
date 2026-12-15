"""Rotas públicas (sem conta, RN-01). Implementação: Lote 1B (produtos) e 1C (categorias)."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Query

from dogmania.adapters.inbound.http.dependencias import ContainerDep, nao_implementado
from dogmania.adapters.inbound.http.esquemas import (
    CategoriaPublica,
    DadosLoja,
    Erro,
    Horario,
    PaginaProdutosPublicos,
    ProdutoDetalhe,
    ProdutoResumo,
)
from dogmania.application.ports.outbound.paginacao import (
    TAMANHO_PAGINA_CATALOGO,
    TAMANHO_PAGINA_MAXIMO,
)

rotas = APIRouter(prefix="/api", tags=["publico"])

_404: dict[int | str, dict[str, Any]] = {
    404: {"model": Erro, "description": "Produto inexistente ou Sem estoque (RN-28)"}
}


@rotas.get("/loja", response_model=DadosLoja, summary="Dados oficiais da loja (RN-35)")
def dados_loja(container: ContainerDep) -> DadosLoja:
    dados = container.obter_dados_loja.executar()
    return DadosLoja(
        nome=dados.nome,
        endereco=dados.endereco,
        cidade=dados.cidade,
        uf=dados.uf,
        cep=dados.cep,
        telefones=list(dados.telefones),
        whatsapp=dados.whatsapp,
        link_whatsapp=dados.link_whatsapp,
        instagram=dados.instagram,
        link_instagram=dados.link_instagram,
        horarios=[Horario(dia=h.dia, abre=h.abre, fecha=h.fecha) for h in dados.horarios],
        observacao_horarios=dados.observacao_horarios,
    )


@rotas.get(
    "/categorias",
    response_model=list[CategoriaPublica],
    summary="Categorias e subcategorias cadastradas, na ordem do menu (F03 · Lote 1C)",
)
def listar_categorias() -> list[CategoriaPublica]:
    raise nao_implementado("1C")


@rotas.get(
    "/produtos",
    response_model=PaginaProdutosPublicos,
    summary="Catálogo: só itens À venda, busca + categoria + subcategoria (F04 · Lote 1B)",
)
def buscar_produtos(
    busca: Annotated[str | None, Query(max_length=100)] = None,
    categoria: UUID | None = None,
    subcategoria: UUID | None = None,
    pagina: Annotated[int, Query(ge=1)] = 1,
    tamanho: Annotated[int, Query(ge=1, le=TAMANHO_PAGINA_MAXIMO)] = TAMANHO_PAGINA_CATALOGO,
) -> PaginaProdutosPublicos:
    raise nao_implementado("1B")


@rotas.get(
    "/produtos/{produto_id}",
    response_model=ProdutoDetalhe,
    responses=_404,
    summary="Página do produto À venda (F05 · Lote 1B)",
)
def obter_produto(produto_id: UUID) -> ProdutoDetalhe:
    raise nao_implementado("1B")


@rotas.get(
    "/produtos/{produto_id}/relacionados",
    response_model=list[ProdutoResumo],
    responses=_404,
    summary="Até 4 da mesma categoria, sem completar com outras (RN-29 · Lote 1B)",
)
def relacionados(produto_id: UUID) -> list[ProdutoResumo]:
    raise nao_implementado("1B")


@rotas.get(
    "/destaques",
    response_model=list[ProdutoResumo],
    summary="Até 4 À venda mais recentes, do mais novo ao mais antigo (RN-30 · Lote 1B)",
)
def destaques() -> list[ProdutoResumo]:
    raise nao_implementado("1B")
