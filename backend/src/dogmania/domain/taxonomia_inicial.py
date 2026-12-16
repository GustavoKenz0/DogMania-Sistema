"""Taxonomia com que o sistema começa (regras de negócio, seção 8) e associações da RN-12.

Os ids são estáveis (uuid5), para que semente do banco, testes e respostas simuladas do
frontend usem os mesmos valores. Depois da semente, mudanças são feitas pelo painel (RN-10).
"""

from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID, uuid5

from dogmania.domain.categoria import Categoria, Subcategoria, ligar
from dogmania.domain.valores import NomeCategoria, NomeSubcategoria

NAMESPACE_TAXONOMIA = UUID("6f1c2a52-8d0e-4c43-9a55-6c1f0e2b9d10")


@dataclass(frozen=True, slots=True)
class SubcategoriaInicial:
    nome: str
    # (categoria, subcategoria) do animal a que esta seção geral se liga (RN-12, ADR-002 2.6).
    ligada_a: tuple[str, str] | None = None


@dataclass(frozen=True, slots=True)
class CategoriaInicial:
    nome: str
    subcategorias: tuple[SubcategoriaInicial, ...]


def _proprias(*nomes: str) -> tuple[SubcategoriaInicial, ...]:
    return tuple(SubcategoriaInicial(n) for n in nomes)


def _s(nome: str, categoria: str | None = None, sub: str | None = None) -> SubcategoriaInicial:
    return SubcategoriaInicial(nome, (categoria, sub) if categoria and sub else None)


TAXONOMIA_INICIAL: tuple[CategoriaInicial, ...] = (
    CategoriaInicial(
        "Cães",
        _proprias(
            "Ração",
            "Petiscos e Ossos",
            "Tapetes, Fraldas e Banheiros",
            "Farmácia",
            "Brinquedos",
            "Coleiras, Guias e Peitorais",
            "Beleza e Limpeza",
            "Camas e Cobertores",
            "Casas e Tocas",
            "Acessórios de Alimentação",
            "Acessórios de Transporte",
            "Portões, Grades e Escadas",
            "Roupas",
        ),
    ),
    CategoriaInicial(
        "Gatos",
        _proprias(
            "Ração",
            "Petiscos",
            "Areias e Banheiros",
            "Farmácia",
            "Brinquedos e Arranhadores",
            "Coleiras, Guias e Peitorais",
            "Beleza e Limpeza",
            "Camas e Cobertores",
            "Casas e Tocas",
            "Acessórios de Alimentação",
            "Caixas de Transporte",
            "Telas e Proteção",
        ),
    ),
    CategoriaInicial(
        "Pássaros",
        _proprias(
            "Rações e Sementes",
            "Petiscos e Frutas",
            "Gaiolas e Viveiros",
            "Brinquedos e Poleiros",
            "Comedouros e Bebedouros",
            "Higiene e Limpeza",
            "Saúde e Suplementos",
            "Acessórios de Transporte",
        ),
    ),
    CategoriaInicial(
        "Peixes",
        _proprias(
            "Ração",
            "Aquários e Beteiras",
            "Filtros e Bombas",
            "Decoração e Plantas",
            "Substratos e Cascalhos",
            "Iluminação e Aquecimento",
            "Tratamento da Água",
            "Saúde e Cuidados",
            "Acessórios de Alimentação",
        ),
    ),
    CategoriaInicial(
        "Outros Pets",
        _proprias(
            "Rações e Alimentos",
            "Petiscos",
            "Gaiolas, Cercados e Terrários",
            "Camas, Tocas e Ninhos",
            "Brinquedos e Exercício",
            "Higiene e Forração",
            "Comedouros e Bebedouros",
            "Saúde e Suplementos",
            "Acessórios de Transporte",
        ),
    ),
    CategoriaInicial(
        "Rações",
        (
            _s("Ração para cães", "Cães", "Ração"),
            _s("Ração para gatos", "Gatos", "Ração"),
            _s("Rações e Sementes para pássaros", "Pássaros", "Rações e Sementes"),
            _s("Ração para peixes", "Peixes", "Ração"),
            _s("Alimentos para outros pets", "Outros Pets", "Rações e Alimentos"),
            _s("Petiscos e Ossos para cães", "Cães", "Petiscos e Ossos"),
            _s("Petiscos para gatos", "Gatos", "Petiscos"),
            _s("Petiscos para pássaros", "Pássaros", "Petiscos e Frutas"),
            _s("Petiscos para outros pets", "Outros Pets", "Petiscos"),
        ),
    ),
    CategoriaInicial(
        "Higiene",
        (
            _s("Shampoos e Condicionadores"),
            _s("Escovas e Pentes"),
            _s("Tapetes, Fraldas e Banheiros", "Cães", "Tapetes, Fraldas e Banheiros"),
            _s("Areias e Banheiros", "Gatos", "Areias e Banheiros"),
            _s("Higiene Bucal"),
            _s("Limpeza de Ambientes"),
            _s("Higiene para pássaros", "Pássaros", "Higiene e Limpeza"),
            _s("Tratamento da Água", "Peixes", "Tratamento da Água"),
            _s("Higiene e Forração para outros pets", "Outros Pets", "Higiene e Forração"),
        ),
    ),
    CategoriaInicial(
        "Brinquedos",
        (
            _s("Brinquedos para cães", "Cães", "Brinquedos"),
            _s("Brinquedos e Arranhadores para gatos", "Gatos", "Brinquedos e Arranhadores"),
            _s("Brinquedos e Poleiros para pássaros", "Pássaros", "Brinquedos e Poleiros"),
            _s("Brinquedos e Exercício para outros pets", "Outros Pets", "Brinquedos e Exercício"),
        ),
    ),
)


def id_categoria_inicial(nome: str) -> UUID:
    return uuid5(NAMESPACE_TAXONOMIA, f"categoria:{nome}")


def id_subcategoria_inicial(categoria: str, nome: str) -> UUID:
    return uuid5(NAMESPACE_TAXONOMIA, f"subcategoria:{categoria}:{nome}")


def montar_categorias_iniciais() -> list[Categoria]:
    """Monta as entidades com ids estáveis e as ligações já resolvidas (nos dois sentidos)."""
    categorias: list[Categoria] = []
    por_chave: dict[tuple[str, str], Subcategoria] = {}
    for ordem, inicial in enumerate(TAXONOMIA_INICIAL, start=1):
        categoria = Categoria.nova(
            NomeCategoria(inicial.nome), ordem=ordem, id=id_categoria_inicial(inicial.nome)
        )
        for sub in inicial.subcategorias:
            criada = categoria.adicionar_subcategoria(
                NomeSubcategoria(sub.nome), id=id_subcategoria_inicial(inicial.nome, sub.nome)
            )
            if sub.ligada_a:
                ligar(criada, por_chave[sub.ligada_a])
            por_chave[(inicial.nome, sub.nome)] = criada
        categorias.append(categoria)
    return categorias


def ligacoes_iniciais() -> list[tuple[UUID, UUID]]:
    """Os 18 pares (seção geral, subcategoria do animal) da semente (ADR-002 2.6). A migração
    0001 tem uma cópia congelada desses dados; a 0003 os move para ``ligacoes_subcategorias``."""
    return [
        (
            id_subcategoria_inicial(categoria.nome, sub.nome),
            id_subcategoria_inicial(*sub.ligada_a),
        )
        for categoria in TAXONOMIA_INICIAL
        for sub in categoria.subcategorias
        if sub.ligada_a
    ]
