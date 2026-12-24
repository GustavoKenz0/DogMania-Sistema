"""Tradução entre linhas do banco e objetos de domínio."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import Row

from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from dogmania.domain.categoria import Categoria, Subcategoria
from dogmania.domain.conta import Papel
from dogmania.domain.produto import Produto
from dogmania.domain.valores import (
    Descricao,
    Disponibilidade,
    ImagemProduto,
    NomeCategoria,
    NomeProduto,
    NomeSubcategoria,
    Preco,
    Selo,
)


def categoria_de(
    linha: Row[Any], subs: list[Row[Any]], ligacoes: dict[UUID, set[UUID]]
) -> Categoria:
    return Categoria(
        id=linha.id,
        nome=NomeCategoria(linha.nome),
        ordem=linha.ordem,
        subcategorias=[
            Subcategoria(
                id=s.id,
                categoria_id=s.categoria_id,
                nome=NomeSubcategoria(s.nome),
                ordem=s.ordem,
                ligadas_ids=set(ligacoes.get(s.id, set())),
            )
            for s in subs
        ],
    )


def subcategoria_para_linha(sub: Subcategoria) -> dict[str, Any]:
    return {
        "id": sub.id,
        "categoria_id": sub.categoria_id,
        "nome": sub.nome.valor,
        "ordem": sub.ordem,
    }


def produto_de(linha: Row[Any]) -> Produto:
    return Produto(
        id=linha.id,
        nome=NomeProduto(linha.nome),
        descricao=Descricao(linha.descricao),
        preco=Preco(linha.preco),
        categoria_id=linha.categoria_id,
        subcategoria_id=linha.subcategoria_id,
        subcategoria_legada=linha.subcategoria_legada,
        selo=Selo.opcional(linha.selo),
        imagem=ImagemProduto.guardada(linha.imagem_url, linha.imagem_chave),
        disponibilidade=Disponibilidade(linha.disponibilidade),
        criado_em=linha.criado_em,
        atualizado_em=linha.atualizado_em,
        imagens_extras=tuple(_extra_guardada(item) for item in linha.imagens_extras),
    )


def _extra_guardada(item: object) -> ImagemProduto:
    """Um item estranho no JSONB vira foto inválida, sem derrubar a leitura do catálogo."""
    dados = item if isinstance(item, dict) else {}
    return ImagemProduto.guardada(dados.get("url"), dados.get("chave"))


def produto_para_linha(produto: Produto) -> dict[str, Any]:
    return {
        "id": produto.id,
        "nome": produto.nome.valor,
        "descricao": produto.descricao.valor,
        "preco": produto.preco.valor,
        "categoria_id": produto.categoria_id,
        "subcategoria_id": produto.subcategoria_id,
        "subcategoria_legada": produto.subcategoria_legada,
        "selo": produto.selo.valor if produto.selo else None,
        "imagem_url": produto.imagem.url,
        "imagem_chave": produto.imagem.chave,
        "imagens_extras": [
            {"chave": i.chave} if i.chave is not None else {"url": i.url}
            for i in produto.imagens_extras
        ],
        "disponibilidade": produto.disponibilidade.value,
        "criado_em": produto.criado_em,
        "atualizado_em": produto.atualizado_em,
    }


def auditoria_de(linha: Row[Any]) -> RegistroAuditoria:
    return RegistroAuditoria(
        id=linha.id,
        ocorrido_em=linha.ocorrido_em,
        conta_id=linha.conta_id,
        conta_papel=Papel(linha.conta_papel),
        acao=AcaoAuditoria(linha.acao),
        tipo_item=TipoItemAuditoria(linha.tipo_item),
        item_id=linha.item_id,
        item_nome=linha.item_nome,
        antes=linha.antes,
        depois=linha.depois,
    )


def auditoria_para_linha(registro: RegistroAuditoria) -> dict[str, Any]:
    return {
        "id": registro.id,
        "ocorrido_em": registro.ocorrido_em,
        "conta_id": registro.conta_id,
        "conta_papel": registro.conta_papel.value,
        "acao": registro.acao.value,
        "tipo_item": registro.tipo_item.value,
        "item_id": registro.item_id,
        "item_nome": registro.item_nome,
        "antes": registro.antes,
        "depois": registro.depois,
    }
