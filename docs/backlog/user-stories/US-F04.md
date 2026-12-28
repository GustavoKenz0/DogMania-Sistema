---
id: US-F04
title: "Busca e listagem pública"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "1B"
regras: ["RN-12", "RN-19", "RN-22", "RN-23", "RN-24", "RN-25", "RN-26", "RN-27", "RN-48"]
requisitos: ["RF-CLI-03", "RF-CLI-04", "RF-CLI-05", "RF-CLI-09", "RF-NAV-01"]
tags: [catalogo, busca, publico]
ports: ["[[BuscarCatalogoPort]]", "[[CatalogoPublicoPort]]", "[[CategoriaRepositoryPort]]"]
classes: ["[[Produto]]", "[[FiltroCatalogo]]", "[[OrdemCatalogo]]", "[[ProdutoPublico]]"]
tables: ["[[produtos]]", "[[categorias]]", "[[subcategorias]]"]
tests: ["[[test_casos_de_uso_catalogo.py]]", "[[test_adaptadores_memoria.py]]", "[[test_api_catalogo.py]]", "[[test_catalogo_sql.py]]", "[[PaginaCatalogo.test.tsx]]", "[[contato.test.ts]]", "[[test_catalogo_sql_compilado.py]]", "[[catalogo.spec.ts]]"]
---

# US-F04 — Busca e listagem pública

**Como** visitante da loja (sem conta, RN-01), **quero** pesquisar e filtrar os produtos À venda por categoria e subcategoria, com páginas de 12 itens, **para** encontrar o que procuro e voltar ao mesmo resultado pelo endereço da página.

Decisões técnicas: [ADR-004](../../architecture/adrs/ADR-004-catalogo-publico.md).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Listagem só com itens À venda (RN-19, RN-22)
  Dado 3 produtos À venda e 1 Sem estoque
  Quando abro /catalogo
  Então vejo os 3 À venda, "3 produtos" e nenhum dado do Sem estoque

Cenário: Busca parcial sem caixa e sem acento no nome ou na descrição (RN-23)
  Dado o produto "Ração Premium" e outro com "petisco de frango" só na descrição
  Quando busco "RACAO" ou "Frango"
  Então cada busca encontra o produto correspondente

Cenário: Busca combinada com categoria e subcategoria (RN-26)
  Dado "Ração Premium" em Cães › Ração e "Ração Gato" em Gatos › Ração
  Quando busco "racao" com a categoria Cães
  Então só "Ração Premium" aparece

Cenário: Subcategoria com classificação compartilhada (RN-12, RN-25)
  Dado um produto cadastrado em Cães › Ração, ligada a Rações › Ração para cães
  Quando filtro por Rações › Ração para cães
  Então o produto aparece, sem cadastro duplicado
  E ao filtrar só pela categoria Rações ele também aparece

Cenário: Mais recentes primeiro e 12 por página (RN-48)
  Dado 13 produtos À venda
  Quando abro /catalogo
  Então a página 1 tem os 12 mais recentes, do mais novo ao mais antigo
  E a página 2 tem o mais antigo

Cenário: Filtros e página ficam no endereço (RN-48, RF-NAV-01)
  Dado o endereço /catalogo?busca=racao&categoria=<Cães>&pagina=2
  Quando recarrego a página
  Então a busca, a categoria e a página continuam aplicadas
  E trocar de página preserva busca, categoria e subcategoria
```

### Alternativo
```gherkin
Cenário: Todos remove a categoria e preserva a busca (RN-24, RN-26)
  Dado a busca "racao" com a categoria Cães
  Quando escolho Todos
  Então a categoria e a subcategoria saem do endereço e a busca continua

Cenário: Trocar a categoria preserva o termo e limpa a subcategoria
  Dado a busca "racao" com Cães › Ração
  Quando escolho Gatos
  Então o endereço tem busca=racao e categoria=<Gatos>, sem subcategoria

Cenário: Nenhum resultado (RN-27, RF-CLI-09)
  Quando busco um termo sem correspondência
  Então vejo "Nenhum produto encontrado" com a sugestão de ajustar a busca ou os filtros

Cenário: Termo só com espaços
  Quando busco "   "
  Então vejo o catálogo inteiro, como sem busca

Cenário: Ordenação por menor preço, maior preço e nome A–Z (RN-48)
  Dado produtos com preços e nomes diferentes
  Quando escolho "Ordenar por" menor preço, maior preço ou nome (A–Z)
  Então a lista sai nessa ordem, com desempate estável
  E o endereço guarda ordem=<valor>, preservada na paginação e na troca de filtros

Cenário: Ordem inválida volta ao padrão (RN-48)
  Quando abro /catalogo?ordem=xyz ou chamo GET /api/produtos?ordem=xyz
  Então vejo os mais recentes, sem erro (a API responde 200)
```

### Exceção
```gherkin
Cenário: Página ou filtro inválido no endereço volta ao padrão sem erro (RN-48, RN-26)
  Quando abro /catalogo?pagina=abc, ?pagina=0, ?pagina=999 ou ?categoria=xyz
  Então vejo a página 1 do catálogo sem categoria, sem mensagem de erro

Cenário: Categoria ou subcategoria inexistente não classifica errado (RN-26)
  Quando filtro por um id de categoria ou subcategoria que não existe
  Então a API devolve a lista vazia, nunca produtos de outra seção

Cenário: Subcategoria de outra categoria no endereço
  Dado as categorias carregadas
  Quando o endereço tem categoria=<Cães> e subcategoria=<Gatos › Ração>
  Então a tela descarta a subcategoria inválida

Cenário: Termo com curingas de SQL
  Quando busco "100%" ou "a_b"
  Então "%" e "_" são tratados como texto, não como curinga
```

### Caos
```gherkin
Cenário: Banco fora do ar (RF-CLI-09, F17)
  Dado o banco indisponível
  Quando abro /catalogo
  Então a API responde 503 "servico_indisponivel"
  E a tela informa que não foi possível confirmar a disponibilidade, oferece "Tentar novamente" e o WhatsApp
  E a falha nunca aparece como "Nenhum produto encontrado"

Cenário: Falha comum da API
  Quando a API responde 500
  Então vejo a mensagem de falha com "Tentar novamente", não a lista vazia

Cenário: Taxonomia indisponível para os filtros
  Quando GET /api/categorias falha
  Então a listagem continua funcionando com os filtros válidos do endereço
```

## Definition of Ready
- [x] Regras citadas existem em `docs/regras-de-negocio.md` (nada inventado)
- [x] Rotas e esquemas no contrato: `GET /api/produtos`; o parâmetro `ordem` foi aprovado pelo `tech-lead` em 15/12/2026 (ADR-004, seção 3)
- [x] Portas: `CatalogoPublicoPort` (ADR-002) com `FiltroCatalogo` ajustado no ADR-004; `appsec-security`: rota só de leitura, sem sessão; consultas parametrizadas; curingas de LIKE escapados; termo limitado a 100 caracteres pelo contrato; nenhum item Sem estoque em qualquer consulta

## Definition of Done
- [x] Testes escritos antes (vermelho) e agora verdes; sem regressão local
- [x] E2E `catalogo.spec.ts` verde em 15/12/2026 (celular, tablet e computador, axe WCAG A/AA)
- [x] Integração SQL (`test_catalogo_sql.py`): CI verde em 16/12/2026 com PostgreSQL (run 49742870221)
- [x] Autorrevisão `code-reviewer` sem apontamentos bloqueantes
- [x] Rastreabilidade atualizada
- [x] Laudo do `quality-auditor` (abaixo); fechamento depois do CI

## Laudo parcial (`quality-auditor`, 15/12/2026)

Ver o laudo parcial do Lote 1B em [US-F06](US-F06.md). O laudo de DoD está no fim desta história.

## Revisão independente (`code-reviewer`)
Aprovado com ressalvas, 15/12/2026, sem bloqueantes. Corrigidos antes do commit, cada um com teste primeiro:
- página enorme (`?pagina=200000000` ou `10**30`) não chega ao OFFSET: responde 200 com a lista vazia;
- `?busca=%00` e outros caracteres de controle saem do termo (antes: 503 no psycopg);
- falha e serviço fora do ar mostram a frase de disponibilidade, com nova tentativa e WhatsApp, no catálogo e no produto;
- `Cache-Control: no-store` em `/api/produtos*` e `/api/destaques` (RN-19);
- total e página no mesmo snapshot (`count(*) OVER ()`);
- falha registrada em nível `error` com rastro;
- escape do LIKE depois de normalizar, no SQL, e `EXPLAIN` confirmando o índice trigram (integração, CI);
- `OrdemCatalogo` em módulo neutro (`application/catalogo_tipos.py`);
- página além do fim volta à primeira também sem resultados.
Riscos aceitos e pendências: ADR-004, seção 4. Situação em 16/12/2026: E2E executado e verde (15/12/2026); integração com Postgres: CI verde em 16/12/2026 com PostgreSQL (run 49742870221) (ver laudo).

## Laudo (`quality-auditor`, 16/12/2026): aprovado com pendência de CI

| Verificação | Resultado |
| --- | --- |
| Critérios BDD × testes | Todos os 19 cenários têm teste. Busca, filtros, RN-12, ordem, página e curingas: `test_casos_de_uso_catalogo.py`, `test_api_catalogo.py`, `test_catalogo_sql_compilado.py`; tela (endereço, Todos, troca de categoria, subcategoria inválida, vazio, 500, 503, taxonomia indisponível, ordenação): `PaginaCatalogo.test.tsx`, `contato.test.ts`; ponta a ponta: `catalogo.spec.ts` |
| Regras | RN-12, RN-19, RN-22 a RN-27 e RN-48 cobertas pelos testes acima (RN-19: filtro `a_venda` em toda consulta e `no-store`) |
| Testes locais (orquestrador, 15/12/2026) | Backend 417 passaram, 55 pulados (integração SQL sem Postgres), cobertura 91,46% (mínimo 85%); `ruff check`, `ruff format`, `mypy --strict` limpos; `test_contrato_openapi.py` verde. Frontend: Vitest 268/268, lint, typecheck e build limpos |
| E2E (Chrome local, 15/12/2026) | 111 passaram e 6 pulados (pulos condicionais: teclado e passagem de ponteiro em celular e tablet) em celular, tablet e computador, com axe WCAG A/AA; inclui `catalogo.spec.ts` e a regressão dos Lotes 0 e 1A. O orquestrador corrigiu 4 seletores ambíguos/condição de corrida só nas specs |
| Revisão independente (`code-reviewer`) | Aprovado com ressalvas, sem bloqueantes; ressalvas corrigidas com teste antes |
| Contrato | `ordem` em `GET /api/produtos` (ADR-004 §3, aprovado) e `ligadas_ids` (ADR-005, aprovado) presentes no `openapi-v0.json`; nenhum `associada_a_id` restante. O 503 das rotas públicas não é declarado no contrato, por decisão do ADR-004 §2.1 |
| Pendente | CI verde em 16/12/2026 com PostgreSQL (run 49742870221) (`tests/integration/test_catalogo_sql.py`, inclusive o `EXPLAIN` do índice trigram) |
| Correção de rastreabilidade | Frontmatter citava `parametros.test.ts`, que não existe; trocado por `contato.test.ts` (onde estão os testes de `parametros.ts`) e `test_catalogo_sql_compilado.py` |

## Barra de filtros (28/12/2026, pedido do Kenzo)

- Busca, categoria, subcategoria e ordenação na mesma linha no computador, com ícones e estado de filtro escolhido. "Só promoções" virou chave (`role="switch"`).
- Etiquetas dos filtros em uso, com remoção uma a uma e "Limpar filtros"; remover a categoria remove também a subcategoria (RN-26), e o foco vai para o título da lista.
- Os seletores continuam nativos. A lista aberta usa o visual da loja só onde o navegador permite (`appearance: base-select`) e há mouse.
- Testes em `catalogo.spec.ts`: filtros na mesma linha e removíveis, nome comprido antes da seta e foco da busca.
