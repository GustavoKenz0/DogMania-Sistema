"""Tradução entre linhas do banco e objetos de domínio."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from sqlalchemy import Row

from dogmania.domain.auditoria import RegistroAuditoria
from dogmania.domain.categoria import Categoria, Subcategoria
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
    imagem = (
        ImagemProduto.por_url(linha.imagem_url)
        if linha.imagem_url
        else ImagemProduto.armazenada(linha.imagem_chave)
    )
    return Produto(
        id=linha.id,
        nome=NomeProduto(linha.nome),
        descricao=Descricao(linha.descricao),
        preco=Preco(linha.preco),
        categoria_id=linha.categoria_id,
        subcategoria_id=linha.subcategoria_id,
        subcategoria_legada=linha.subcategoria_legada,
        selo=Selo.opcional(linha.selo),
        imagem=imagem,
        disponibilidade=Disponibilidade(linha.disponibilidade),
        criado_em=linha.criado_em,
        atualizado_em=linha.atualizado_em,
    )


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
        "disponibilidade": produto.disponibilidade.value,
        "criado_em": produto.criado_em,
        "atualizado_em": produto.atualizado_em,
    }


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
