---
id: ADR-005
title: Categorias e subcategorias (Lote 1C — F03) e ligações múltiplas da RN-12
type: adr
status: aprovado
date: 2026-12-15
roles: [tech-lead, appsec-security, mid-development, qa-sdet]
---

# ADR-005 — Categorias, subcategorias e ligações múltiplas da RN-12

**Status:** Aprovado pelo `tech-lead` (orquestrador) em 15/12/2026.
**Papéis:** `tech-lead` (contrato), `mid-development`, `qa-sdet`, `appsec-security`
**História:** [US-F03](../../backlog/user-stories/US-F03.md)

## 1. Contexto

A RN-12 (regras v2.1, 15/12/2026) diz que, ao criar ou editar uma subcategoria, o administrador "pode marcar em **quais outras subcategorias** ela também aparece", e que a ligação vale nos dois sentidos. O RF-ADM-NOV-01 repete: "pode ligá-la a outras subcategorias".

O contrato v0 ([ADR-002](ADR-002-contrato-v0-e-portas.md)) tinha **um** campo de ligação por subcategoria (`associada_a_id: uuid | null`) em `SubcategoriaEntrada`, `SubcategoriaPublica` e `SubcategoriaAdmin`, e o modelo seguia o contrato (coluna `subcategorias.associada_a_id`).

### Por que o campo único impedia a RN-12

1. **Tela:** no formulário de uma subcategoria só dava para marcar uma ligação.
2. **Casos reais que não cabem:** com uma ligação de saída por subcategoria, só cabem grafos com no máximo um ciclo por componente. Exemplo: "Higiene › Shampoos e Condicionadores", "Escovas e Pentes" e "Higiene Bucal" ligadas cada uma a "Cães › Beleza e Limpeza" **e** a "Gatos › Beleza e Limpeza" (6 ligações, 5 subcategorias, dois ciclos).
3. **Desfazer:** uma ligação gravada no outro lado não aparecia no formulário desta subcategoria.

O Lote 1C parou antes de implementar e propôs a mudança abaixo, aprovada.

## 2. Decisões

### 2.1 Contrato (mudança de esquema aprovada)

| Esquema | Antes | Agora |
| --- | --- | --- |
| `SubcategoriaEntrada` (POST/PUT) | `associada_a_id: uuid \| null` | `ligadas_ids: uuid[]` (padrão `[]`, até 50). O PUT **substitui** o conjunto inteiro de ligações. |
| `SubcategoriaPublica` / `SubcategoriaAdmin` | `associada_a_id: uuid \| null` | `ligadas_ids: uuid[]`, simétrico: se A está em `B.ligadas_ids`, B está em `A.ligadas_ids`. Ordem do menu (categoria, depois subcategoria). |

- Rotas e códigos de resposta não mudaram. `docs/api/openapi-v0.json` e `frontend/src/api/esquema.d.ts` foram regerados.
- 422 com o campo `ligadas_ids`: mais de 50, id inexistente, autoligação. Ids repetidos na entrada são aceitos e contados uma vez.
- **Limite de 50 é invariante do domínio nas duas pontas** (`ligar`, revisão de 15/12): nenhuma subcategoria passa de 50 ligações distintas, venham de onde vierem; a ponta cheia recusa a nova ligação com 422 em `ligadas_ids`. Como o invariante impede passar de 50, renomear repetindo o conjunto atual nunca dá 422. O `maxItems: 50` do contrato conta as entradas cruas do corpo (com repetidos); não foi mudado.

### 2.2 Ligação dentro da mesma categoria: permitida

A RN-12 não restringe a categoria; o domínio do Lote 0 proibia ("associacao_invalida"). Decisão: **só a autoligação é proibida** (não inventar regra). `domain/categoria.py` passou a ter `ligar(a, b)` e `desligar(a, b)`, que gravam as duas pontas.

### 2.3 Auditoria das ligações

Cada ligação criada ou desfeita gera **um registro próprio**, na mesma transação da mudança, com `acao=edicao`, `tipo_item=subcategoria`, item = a subcategoria editada (ou excluída) e:

- criada: `antes={"ligada_a": null}`, `depois={"ligada_a": {"id", "nome": "Categoria › Subcategoria"}}`;
- desfeita: o inverso.

O enum `AcaoAuditoria` (filtro de `GET /api/admin/auditoria`) não mudou. Os demais registros: criação/edição/exclusão de categoria com `{"nome"}` (a exclusão também lista as subcategorias); de subcategoria com `{"nome", "categoria"}`; excluir uma categoria grava também a exclusão de cada subcategoria e cada ligação desfeita. Edição grava registro mesmo sem mudança de valor (RN-45: cada gravação tem o seu).

### 2.4 Modelo e migração

- Tabela `ligacoes_subcategorias (subcategoria_a_id, subcategoria_b_id)`: chave primária no par, `CHECK (subcategoria_a_id < subcategoria_b_id)` (cada ligação guardada uma vez), FKs `ON DELETE CASCADE` nas duas pontas (excluir a subcategoria desfaz as ligações, RN-12), índice em `subcategoria_b_id`.
- Migração `0003_ligacoes_subcategorias`: cria a tabela, copia os pares existentes de `subcategorias.associada_a_id` (os 18 da semente, ADR-002 2.6) e remove a coluna. O `downgrade` volta a coluna e aponta cada subcategoria para uma das ligadas (com várias ligações, as demais se perdem).
- A `0001` não importa mais o domínio: a taxonomia inicial e os 18 pares estão congelados nela (mesmo namespace e mesmos `uuid5`). `tests/unit/test_migracao_0001_congelada.py` confere que as linhas são idênticas às de `taxonomia_inicial` e que a migração não importa `dogmania.domain`.
- `test_categorias_sql.py::TestMigracao0003` sobe até a 0002 com dados (par recíproco e ligação extra), aplica a 0003 (cada par uma vez), volta um passo e sobe de novo.
- Repositório SQL: ver 2.7 (gravação não destrutiva). Violações que são regra viram `RegraVioladaError` (409) pelo nome da restrição (`erro.orig.diag.constraint_name`), não pelo texto: índice único de nome → `categoria_duplicada`/`subcategoria_duplicada`; FK `RESTRICT` de produtos (`fk_produtos_categoria_id`, `fk_produtos_subcategoria_id`) ao excluir → `categoria_com_produtos`/`subcategoria_com_produtos` ("Mova os produtos…"), para o caso de um produto ser cadastrado entre a contagem e o `DELETE`. Outra violação continua 503.
- Adaptador em memória: imita o `CASCADE` tirando das ligações os ids que deixaram de existir.

### 2.5 Ponto único de leitura das ligações

`dogmania/domain/classificacao.py` é o único lugar que lê as ligações para o catálogo (Lote 1B):

- `subcategorias_equivalentes(categorias, subcategoria_id) -> set[UUID]`: a própria + ligadas diretamente, nos dois sentidos; sem propagar; id inexistente → vazio (assinatura inalterada).
- `subcategorias_ligadas_a_categoria(categorias, categoria_id) -> set[UUID]`: subcategorias de **outras** categorias ligadas a alguma subcategoria da categoria; categoria inexistente → vazio.

As duas funções aceitam ligação registrada numa ponta só (robustez) e ignoram ids órfãos. A resposta `ligadas_ids` da API também é calculada por elas.

### 2.6 Outras decisões do lote

| Tema | Decisão | Motivo |
| --- | --- | --- |
| Falha de banco | `ServicoIndisponivel` → 503 `servico_indisponivel` em leitura e escrita | F17: a tela mostra "indisponível", nunca lista vazia nem sucesso (mesmo padrão do F07) |
| Mensagem do 409 de exclusão | "A categoria tem N produto(s) vinculado(s). Mova os produtos para outra categoria antes de excluir." (idem subcategoria) | RN-10: informar quantos |
| Exclusão de subcategoria | Conta só os produtos cadastrados nela; produtos das ligadas não bloqueiam | Eles pertencem à outra subcategoria (RN-12: o produto é cadastrado uma vez) |
| Anti-IDOR | A subcategoria precisa ser da categoria do caminho; senão 404 | Não alterar item por id cruzado |
| Ordem de nova categoria/subcategoria | Fim da lista (`max(ordem) + 1`) | As regras não definem reordenação |
| Contagens da lista admin | `contar_por_categoria` / `contar_por_subcategoria` por item, na mesma transação (≈81 consultas indexadas com a taxonomia inicial) | Evita porta nova compartilhada nesta onda; trocar por uma consulta agrupada se a medição do Lote 4 apontar lentidão |
| ↳ desde 22/12/2026 | Substituída pela contagem agrupada da [ADR-011](ADR-011-contagem-agrupada-de-produtos.md) | 84 consultas viraram 4 |

### 2.7 Escritas concorrentes (revisão independente de 15/12/2026)

Problema (bloqueante da revisão): cada escrita lia a taxonomia, alterava o objeto e o `salvar` regravava a categoria inteira, apagando subcategorias e ligações ausentes do objeto. Duas contas gravando ao mesmo tempo podiam apagar ou desfazer o que a outra acabou de gravar, **sem registro de auditoria** (RN-38).

Decisões:

1. **Trava de escrita.** `CategoriaRepositoryPort.bloquear_para_escrita()`. No PostgreSQL: `SELECT pg_advisory_xact_lock(2026121503)` (constante `TRAVA_ESCRITA_TAXONOMIA` em `adapters/outbound/sqlalchemy/repositorios.py`; liberada sozinha no commit ou rollback). Em memória: sem efeito. `GerirCategorias._transacao` chama a trava **antes** do `listar()`, em toda escrita; a listagem admin e a leitura pública não travam. As escritas da taxonomia ficam em fila, cada uma lê o estado confirmado pela anterior e grava o seu registro (RN-45: a última vence, cada uma auditada).
2. **`salvar` não destrutivo.** Não apaga subcategoria ausente do objeto; só faz `UPDATE` das linhas que mudaram e grava só a diferença das ligações (lê os pares atuais das subcategorias do objeto, apaga os que sobraram e insere os que faltam com `ON CONFLICT DO NOTHING`).
3. **Exclusão explícita.** `CategoriaRepositoryPort.remover_subcategoria(id)`; as ligações saem pelo `ON DELETE CASCADE` (em memória, o adaptador imita). O caso de uso audita cada ligação desfeita antes de excluir.

Testes: `tests/integration/test_categorias_sql.py::TestEscritaConcorrente` (objeto antigo não apaga a subcategoria criada por outra conexão; só a diferença das ligações; a segunda escrita espera a trava; produto criado entre a contagem e a exclusão → 409) e `tests/unit/test_casos_de_uso_categorias.py::TestSerializacaoDasEscritas` (trava antes do `listar` em toda escrita).

Alternativa descartada: versão otimista por categoria (exigiria campo novo no contrato, fora do escopo sem novo ADR).

## 3. Consequências

- **Lote 1B:** não lê mais `associada_a_id`; o catálogo recebe a lista de ids calculada por `classificacao.py`.
- **Lote 1D:** respostas simuladas de `GET /api/categorias` usam `ligadas_ids`.
- Testes do Lote 0 ajustados pelo 1C (dono do modelo): `test_entidades.py`, `test_taxonomia.py`, `test_classificacao.py`, `test_migracao_e_semente.py`, `test_api_fundacao.py` (a escrita com CSRF agora responde 201).
