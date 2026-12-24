"""Rotas administrativas. Todas passam por ``require_admin``; escritas também por CSRF."""

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, UploadFile, status

from dogmania.adapters.inbound.http.dependencias import (
    AdminDep,
    ContainerDep,
    EscritaAdmin,
    require_admin,
)
from dogmania.adapters.inbound.http.esquemas import (
    CategoriaAdmin,
    CategoriaEntrada,
    CategoriaRef,
    ComponenteMonitorado,
    ContagemProdutos,
    DisponibilidadeEntrada,
    Erro,
    EstadoMonitoramento,
    FiltroDisponibilidade,
    ImagemEnviada,
    ImagemPorArquivo,
    ImagemPorUrl,
    PaginaAuditoria,
    PaginaProdutosAdmin,
    PainelAlertas,
    ProdutoAdmin,
    ProdutoEntrada,
    SubcategoriaAdmin,
    SubcategoriaEntrada,
    TipoEventoAlerta,
)
from dogmania.adapters.inbound.http.esquemas import EventoAlerta as EventoAlertaDto
from dogmania.adapters.inbound.http.esquemas import RegistroAuditoria as RegistroAuditoriaDto
from dogmania.adapters.inbound.http.rotas.sessao import RESPOSTA_MUITAS_TENTATIVAS
from dogmania.application.ports.inbound.auditoria import ConsultaHistorico
from dogmania.application.ports.inbound.categorias import CategoriaVista, SubcategoriaVista
from dogmania.application.ports.inbound.produtos import (
    TAMANHO_MAXIMO_IMAGEM,
    ConsultaProdutosAdmin,
    EntradaImagem,
    EntradaProduto,
    ProdutoVista,
)
from dogmania.application.ports.outbound.paginacao import (
    TAMANHO_PAGINA_MAXIMO,
    TAMANHO_PAGINA_PADRAO,
)
from dogmania.domain.auditoria import AcaoAuditoria, TipoItemAuditoria
from dogmania.domain.valores import Disponibilidade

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


def _entrada_imagem(imagem: ImagemPorUrl | ImagemPorArquivo) -> EntradaImagem:
    if isinstance(imagem, ImagemPorUrl):
        return EntradaImagem(url=imagem.url)
    return EntradaImagem(chave=imagem.chave)


def _imagem_dto(imagem: EntradaImagem) -> ImagemPorUrl | ImagemPorArquivo:
    if imagem.chave is not None:
        return ImagemPorArquivo(tipo="arquivo", chave=imagem.chave)
    return ImagemPorUrl(tipo="url", url=imagem.url or "")


def _entrada_produto(entrada: ProdutoEntrada) -> EntradaProduto:
    return EntradaProduto(
        nome=entrada.nome,
        descricao=entrada.descricao,
        preco=entrada.preco,
        categoria_id=entrada.categoria_id,
        subcategoria_id=entrada.subcategoria_id,
        selo=entrada.selo,
        imagem=_entrada_imagem(entrada.imagem),
        disponibilidade=entrada.disponibilidade,
        imagens_extras=(
            None
            if entrada.imagens_extras is None
            else tuple(_entrada_imagem(i) for i in entrada.imagens_extras)
        ),
    )


def _produto_admin(vista: ProdutoVista) -> ProdutoAdmin:
    sub = vista.subcategoria
    return ProdutoAdmin(
        id=vista.id,
        nome=vista.nome,
        descricao=vista.descricao,
        preco=vista.preco,
        categoria=CategoriaRef(id=vista.categoria.id, nome=vista.categoria.nome),
        subcategoria=CategoriaRef(id=sub.id, nome=sub.nome) if sub else None,
        subcategoria_legada=vista.subcategoria_legada,
        selo=vista.selo,
        imagem=_imagem_dto(vista.imagem),
        imagem_url=vista.imagem_url,
        imagens_extras=[_imagem_dto(i) for i in vista.imagens_extras],
        fotos_extras=list(vista.fotos_extras),
        disponibilidade=vista.disponibilidade,
        criado_em=vista.criado_em,
        atualizado_em=vista.atualizado_em,
    )


@rotas.get(
    "/produtos",
    response_model=PaginaProdutosAdmin,
    tags=["admin-produtos"],
    summary="Lista com busca por nome/categoria, filtro e contagens (F08 · Lote 2A)",
)
def listar_produtos(
    container: ContainerDep,
    busca: Annotated[str | None, Query(max_length=100)] = None,
    disponibilidade: FiltroDisponibilidade = FiltroDisponibilidade.TODOS,
    promocao: Annotated[
        bool, Query(description='true = aba Em promoção: selo com "promo" (RN-13a, ADR-007)')
    ] = False,
    pagina: Pagina = 1,
    tamanho: Tamanho = TAMANHO_PAGINA_PADRAO,
) -> PaginaProdutosAdmin:
    resultado = container.listar_produtos_admin.executar(
        ConsultaProdutosAdmin(
            termo=busca,
            disponibilidade=(
                None
                if disponibilidade is FiltroDisponibilidade.TODOS
                else Disponibilidade(disponibilidade.value)
            ),
            promocao=promocao,
            pagina=pagina,
            tamanho=tamanho,
        )
    )
    contagem = resultado.contagem
    return PaginaProdutosAdmin(
        itens=[_produto_admin(v) for v in resultado.itens],
        total=resultado.total,
        pagina=resultado.pagina,
        tamanho=resultado.tamanho,
        total_paginas=resultado.total_paginas,
        contagem=ContagemProdutos(
            todos=contagem.todos,
            a_venda=contagem.a_venda,
            sem_estoque=contagem.sem_estoque,
            promocao=contagem.promocao,
        ),
    )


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
    container: ContainerDep,
    admin: AdminDep,
) -> ProdutoAdmin:
    return _produto_admin(
        container.gerir_produtos.cadastrar(admin, idempotency_key, _entrada_produto(entrada))
    )


@rotas.get(
    "/produtos/{produto_id}",
    response_model=ProdutoAdmin,
    responses=_404,
    tags=["admin-produtos"],
    summary="Dados atuais para edição (F10 · Lote 2B)",
)
def obter_produto_admin(produto_id: UUID, container: ContainerDep) -> ProdutoAdmin:
    return _produto_admin(container.gerir_produtos.obter(produto_id))


@rotas.put(
    "/produtos/{produto_id}",
    response_model=ProdutoAdmin,
    responses=_404,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    summary="Editar produto; subcategoria legada é preservada (F10 · Lote 2B)",
)
def editar_produto(
    produto_id: UUID, entrada: ProdutoEntrada, container: ContainerDep, admin: AdminDep
) -> ProdutoAdmin:
    return _produto_admin(
        container.gerir_produtos.editar(admin, produto_id, _entrada_produto(entrada))
    )


@rotas.put(
    "/produtos/{produto_id}/disponibilidade",
    response_model=ProdutoAdmin,
    responses=_404,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    summary="À venda / Sem estoque, sem apagar (F11 · Lote 2A)",
)
def alterar_disponibilidade(
    produto_id: UUID, entrada: DisponibilidadeEntrada, container: ContainerDep, admin: AdminDep
) -> ProdutoAdmin:
    vista = container.gerir_produtos.alterar_disponibilidade(
        admin, produto_id, entrada.disponibilidade
    )
    return _produto_admin(vista)


@rotas.delete(
    "/produtos/{produto_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_404,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    summary="Exclusão definitiva (RN-17 · F12 · Lote 2A)",
)
def excluir_produto(produto_id: UUID, container: ContainerDep, admin: AdminDep) -> None:
    container.gerir_produtos.excluir(admin, produto_id)


@rotas.post(
    "/imagens",
    response_model=ImagemEnviada,
    status_code=status.HTTP_201_CREATED,
    dependencies=[EscritaAdmin],
    tags=["admin-produtos"],
    responses={
        413: {"model": Erro, "description": "Arquivo acima de 5 MB"},
        **RESPOSTA_MUITAS_TENTATIVAS,
    },
    summary="Envio de JPG/PNG/WebP até 5 MB, regravado em WebP (F13 · Lote 2B)",
)
def enviar_imagem(arquivo: UploadFile, container: ContainerDep, admin: AdminDep) -> ImagemEnviada:
    # Um byte além do limite basta para saber que passou, sem ler o resto.
    conteudo = arquivo.file.read(TAMANHO_MAXIMO_IMAGEM + 1)
    guardada = container.enviar_imagem.executar(admin, conteudo)
    return ImagemEnviada(chave=guardada.chave, url=guardada.url)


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
    container: ContainerDep,
    inicio: datetime | None = None,
    fim: datetime | None = None,
    acao: AcaoAuditoria | None = None,
    tipo_item: TipoItemAuditoria | None = None,
    item_id: UUID | None = None,
    pagina: Pagina = 1,
    tamanho: Tamanho = TAMANHO_PAGINA_PADRAO,
) -> PaginaAuditoria:
    resultado = container.consultar_historico.executar(
        ConsultaHistorico(
            inicio=inicio,
            fim=fim,
            acao=acao,
            tipo_item=tipo_item,
            item_id=item_id,
            pagina=pagina,
            tamanho=tamanho,
        )
    )
    return PaginaAuditoria(
        itens=[
            RegistroAuditoriaDto(
                id=r.id,
                ocorrido_em=r.ocorrido_em,
                conta_papel=r.conta_papel,
                acao=r.acao,
                tipo_item=r.tipo_item,
                item_id=r.item_id,
                item_nome=r.item_nome,
                antes=r.antes,
                depois=r.depois,
            )
            for r in resultado.itens
        ],
        total=resultado.total,
        pagina=resultado.pagina,
        tamanho=resultado.tamanho,
        total_paginas=resultado.total_paginas,
    )


@rotas.get(
    "/alertas",
    response_model=PainelAlertas,
    tags=["admin-operacao"],
    summary="Estado do monitoramento e eventos de falha/recuperação (RN-40 · Lote 3)",
)
def painel_alertas(container: ContainerDep) -> PainelAlertas:
    painel = container.consultar_alertas.executar()
    return PainelAlertas(
        estado=EstadoMonitoramento(painel.estado.value),
        verificado_em=painel.verificado_em,
        eventos=[
            EventoAlertaDto(
                id=e.id,
                tipo=TipoEventoAlerta(e.tipo.value),
                componente=ComponenteMonitorado(e.componente.value),
                ocorrido_em=e.ocorrido_em,
                descricao=e.descricao,
                email_enviado=e.email_enviado,
            )
            for e in painel.eventos
        ],
    )
