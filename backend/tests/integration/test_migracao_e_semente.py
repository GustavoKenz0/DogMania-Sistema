"""Esquema inicial, restrições do banco e semente da taxonomia (seção 8, RN-09, RN-10, RN-12)."""

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

from dogmania.domain.taxonomia_inicial import id_categoria_inicial


def _um(motor: Engine, sql: str) -> object:
    with motor.connect() as conn:
        return conn.execute(text(sql)).scalar_one()


def test_semente_das_8_categorias_e_73_subcategorias(banco_limpo: Engine) -> None:
    assert _um(banco_limpo, "select count(*) from categorias") == 8
    assert _um(banco_limpo, "select count(*) from subcategorias") == 73
    # ADR-005: as 18 ligações da semente (ADR-002 2.6) migraram para a tabela de ligações.
    assert _um(banco_limpo, "select count(*) from ligacoes_subcategorias") == 18
    assert (
        _um(
            banco_limpo,
            "select count(*) from information_schema.columns"
            " where table_name = 'subcategorias' and column_name = 'associada_a_id'",
        )
        == 0
    )


def test_ids_da_semente_sao_os_do_dominio(banco_limpo: Engine) -> None:
    with banco_limpo.connect() as conn:
        nome = conn.execute(
            text("select nome from categorias where id = :id"), {"id": id_categoria_inicial("Cães")}
        ).scalar_one()
    assert nome == "Cães"


@pytest.mark.parametrize("nome", ["cães", "CÃES", "Todos", "todos"])
def test_banco_recusa_nome_repetido_ou_todos(banco_limpo: Engine, nome: str) -> None:
    with pytest.raises(IntegrityError), banco_limpo.begin() as conn:
        conn.execute(
            text("insert into categorias (id, nome, ordem) values (gen_random_uuid(), :n, 99)"),
            {"n": nome},
        )


def test_banco_recusa_preco_fora_do_limite(banco_limpo: Engine) -> None:
    categoria = id_categoria_inicial("Cães")
    with pytest.raises(IntegrityError), banco_limpo.begin() as conn:
        conn.execute(
            text(
                "insert into produtos (id, nome, descricao, preco, categoria_id, imagem_url,"
                " disponibilidade, criado_em, atualizado_em) values (gen_random_uuid(), 'Item',"
                " 'Desc', 500000.01, :c, 'https://x.com/a.png', 'a_venda', now(), now())"
            ),
            {"c": categoria},
        )


def test_busca_sem_acento_tem_funcao_e_indice(banco_limpo: Engine) -> None:
    assert _um(banco_limpo, "select dogmania_normalizar('Ração ÁGUA')") == "racao agua"
    assert (
        _um(
            banco_limpo,
            "select count(*) from pg_indexes where indexname = 'ix_produtos_busca_trgm'",
        )
        == 1
    )
