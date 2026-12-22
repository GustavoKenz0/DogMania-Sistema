---
id: ADR-011
title: Contagem agrupada de produtos na lista admin de categorias
type: adr
status: aprovado
date: 2026-12-22
roles: [tech-lead, mid-development, qa-sdet]
---

# ADR-011 — Contagem agrupada de produtos na lista admin de categorias

**Status:** Aprovado pelo `tech-lead` (orquestrador) em 22/12/2026, na T-10 pedida pelo Kenzo. Troca a linha "Contagens da lista admin" da [ADR-005](ADR-005-categorias.md), seção 2.6, que já previa esta mudança.

## 1. Causa

`GET /api/admin/categorias` mostra quantos produtos cada categoria e subcategoria tem (RN-10). `GerirCategorias.listar` pedia essas contagens item por item: um `SELECT count(*)` para cada uma das 8 categorias e das 73 subcategorias. Com as 3 leituras da taxonomia, eram 84 consultas, e cada item novo somava mais uma. O custo estava nas idas ao banco, não no volume de produtos.

## 2. Decisão

- `ProdutoRepositoryPort` ganha `contar_por_classificacao() -> ContagemProdutos`: um só `GROUP BY categoria_id, subcategoria_id`. Quem não tem produto não aparece no resultado e conta como zero.
- `GerirCategorias.listar` usa essa contagem.
- `contar_por_categoria` e `contar_por_subcategoria` continuam onde se conta um item: excluir e editar.
- As regras de classificação e o contrato OpenAPI **não mudam**.

## 3. Medição (22/12/2026)

PostgreSQL 16 em contêiner na máquina de desenvolvimento, taxonomia inicial, caso de uso chamado direto (sem HTTP), 60 leituras por execução, 2 execuções. Consultas contadas pelo evento `before_cursor_execute` do SQLAlchemy.

| Produtos | Consultas antes | Consultas depois | Mediana antes | Mediana depois |
|---|---|---|---|---|
| 0 | 84 | 4 | 93 e 114 ms | 19 e 24 ms |
| 1.000 | 84 | 4 | 103 e 147 ms | 24 e 26 ms |
| 10.000 | 84 | 4 | 115 e 111 ms | 22 e 25 ms |

Os tempos valem só como comparação: a máquina varia e a VPS será outra. O número de consultas é exato.

## 4. Consequências

- A consulta agrupada lê a tabela `produtos` inteira. Com 10.000 produtos levou menos de 5 ms no banco; não precisa de índice novo.
- Renomear categoria ainda conta item por item, só dentro da categoria renomeada (até 14 contagens na taxonomia inicial). Ficou fora da T-10, que trata da listagem.

## 5. Testes

`tests/integration/test_categorias_sql.py::TestConsultasDaListaAdmin`: a lista faz 4 consultas, com a taxonomia inicial e com 15 itens a mais; as contagens são iguais às feitas item a item, incluindo produto sem subcategoria, produto Sem estoque, subcategorias ligadas e itens sem produto. `tests/unit/test_adaptadores_memoria.py::test_contagens` cobre o adaptador em memória.
