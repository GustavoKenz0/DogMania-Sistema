"""Rotas públicas (sem conta, RN-01). Implementação: Lote 1B (produtos) e 1C (categorias)."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Query

from dogmania.adapters.inbound.http.dependencias import ContainerDep
from dogmania.adapters.inbound.http.esquemas import (
    CategoriaPublica,
    CategoriaRef,
    DadosLoja,
    Erro,
    Horario,
    PaginaProdutosPublicos,
    ProdutoDetalhe,
    ProdutoResumo,
    SubcategoriaPublica,
)
from dogmania.application.catalogo_tipos import OrdemCatalogo
from dogmania.application.ports.inbound.catalogo import ConsultaCatalogo, ProdutoPublico
from dogmania.application.ports.outbound.paginacao import (
    TAMANHO_PAGINA_CATALOGO,
    TAMANHO_PAGINA_MAXIMO,
)

rotas = APIRouter(prefix="/api", tags=["publico"])

_404: dict[int | str, dict[str, Any]] = {
    404: {"model": Erro, "description": "Produto inexistente ou Sem estoque (RN-28)"}
}


_DESCRICAO_ORDEM = (
    "Ordenação (RN-48, ADR-004): recentes (padrão), menor_preco, maior_preco ou nome. "
    "Valor desconhecido volta para recentes, sem erro."
)


def ordem_do_catalogo(valor: str | None) -> OrdemCatalogo:
    """Texto livre do endereço → ordem; inválido ou ausente vira a padrão (RN-48)."""
    try:
        return OrdemCatalogo(valor) if valor else OrdemCatalogo.RECENTES
    except ValueError:
        return OrdemCatalogo.RECENTES


def _resumo(produto: ProdutoPublico) -> ProdutoResumo:
    return ProdutoResumo(
        id=produto.id,
        nome=produto.nome,
        preco=produto.preco,
        categoria=CategoriaRef(id=produto.categoria.id, nome=produto.categoria.nome),
        subcategoria=(
            CategoriaRef(id=produto.subcategoria.id, nome=produto.subcategoria.nome)
            if produto.subcategoria
            else None
        ),
        selo=produto.selo,
        imagem_url=produto.imagem_url,
    )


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
def listar_categorias(container: ContainerDep) -> list[CategoriaPublica]:
    # Ligações já simétricas (RN-12, ADR-005); valem assim que a mudança é confirmada (RN-10).
    return [
        CategoriaPublica(
            id=c.id,
            nome=c.nome,
            subcategorias=[
                SubcategoriaPublica(id=s.id, nome=s.nome, ligadas_ids=list(s.ligadas_ids))
                for s in c.subcategorias
            ],
        )
        for c in container.listar_categorias.executar()
    ]


_DESCRICAO_PROMOCAO = (
    'true = só produtos com selo de promoção: o selo contém "promo", sem caixa e sem acento '
    "(RN-13a, ADR-007). Usado pela faixa de promoções da home."
)


@rotas.get(
    "/produtos",
    response_model=PaginaProdutosPublicos,
    summary="Catálogo: só itens À venda, busca + categoria + subcategoria (F04 · Lote 1B)",
)
def buscar_produtos(
    container: ContainerDep,
    busca: Annotated[str | None, Query(max_length=100)] = None,
    categoria: UUID | None = None,
    subcategoria: UUID | None = None,
    promocao: Annotated[bool, Query(description=_DESCRICAO_PROMOCAO)] = False,
    pagina: Annotated[int, Query(ge=1)] = 1,
    tamanho: Annotated[int, Query(ge=1, le=TAMANHO_PAGINA_MAXIMO)] = TAMANHO_PAGINA_CATALOGO,
    ordem: Annotated[str | None, Query(description=_DESCRICAO_ORDEM)] = None,
) -> PaginaProdutosPublicos:
    resultado = container.buscar_catalogo.executar(
        ConsultaCatalogo(
            termo=busca,
            categoria_id=categoria,
            subcategoria_id=subcategoria,
            promocao=promocao,
            ordem=ordem_do_catalogo(ordem),
            pagina=pagina,
            tamanho=tamanho,
        )
    )
    return PaginaProdutosPublicos(
        itens=[_resumo(p) for p in resultado.itens],
        total=resultado.total,
        pagina=resultado.pagina,
        tamanho=resultado.tamanho,
        total_paginas=resultado.total_paginas,
    )


@rotas.get(
    "/produtos/{produto_id}",
    response_model=ProdutoDetalhe,
    responses=_404,
    summary="Página do produto À venda (F05 · Lote 1B)",
)
def obter_produto(produto_id: UUID, container: ContainerDep) -> ProdutoDetalhe:
    produto = container.obter_produto_publico.executar(produto_id)
    return ProdutoDetalhe(
        **_resumo(produto).model_dump(),
        descricao=produto.descricao,
        fotos_extras=list(produto.fotos_extras),
    )


@rotas.get(
    "/produtos/{produto_id}/relacionados",
    response_model=list[ProdutoResumo],
    responses=_404,
    summary="Até 4 da mesma categoria, sem completar com outras (RN-29 · Lote 1B)",
)
def relacionados(produto_id: UUID, container: ContainerDep) -> list[ProdutoResumo]:
    return [_resumo(p) for p in container.listar_relacionados.executar(produto_id)]


@rotas.get(
    "/destaques",
    response_model=list[ProdutoResumo],
    summary="Até 4 À venda mais recentes, do mais novo ao mais antigo (RN-30 · Lote 1B)",
)
def destaques(container: ContainerDep) -> list[ProdutoResumo]:
    return [_resumo(p) for p in container.listar_destaques.executar()]
