---
id: US-F05
title: "Cartão, página do produto e relacionados"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "1B"
regras: ["RN-17", "RN-19", "RN-27", "RN-28", "RN-29", "RN-30"]
requisitos: ["RF-CLI-05", "RF-CLI-06", "RF-NAV-01"]
tags: [catalogo, produto, publico]
ports: ["[[ObterProdutoPublicoPort]]", "[[ListarRelacionadosPort]]", "[[ListarDestaquesPort]]", "[[CatalogoPublicoPort]]"]
classes: ["[[Produto]]", "[[ProdutoPublico]]"]
tables: ["[[produtos]]"]
tests: ["[[test_casos_de_uso_catalogo.py]]", "[[test_adaptadores_memoria.py]]", "[[test_api_catalogo.py]]", "[[test_catalogo_sql.py]]", "[[PaginaProduto.test.tsx]]", "[[catalogo.spec.ts]]"]
---

# US-F05 — Cartão, página do produto e relacionados

**Como** visitante, **quero** reconhecer cada produto pelo cartão e abrir a página dele com todos os dados e até 4 produtos da mesma categoria, **para** decidir se falo com a loja, sem nunca ver um produto que não está À venda.

Decisões técnicas: [ADR-004](../../architecture/adrs/ADR-004-catalogo-publico.md).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Cartão reconhecível (RN-27)
  Dado um produto À venda com selo "Promoção"
  Então o cartão mostra imagem, nome, categoria, preço "R$ 1.299,90" e o selo
  E o cartão leva a /produto/<id>

Cenário: Página do produto (RN-28, RF-CLI-06)
  Quando abro /produto/<id> de um produto À venda
  Então vejo imagem, nome, descrição, preço, categoria, subcategoria e selo
  E o botão para conversar com a loja sobre ele

Cenário: Produto com várias fotos (RN-14, ADR-013)
  Então a página mostra a principal e as miniaturas; os detalhes estão na US-F13

Cenário: Relacionados da mesma categoria (RN-29)
  Dado 6 outros produtos À venda na mesma categoria e 3 em outra
  Quando abro a página do produto
  Então vejo 4 relacionados, todos da mesma categoria, sem o próprio produto, os mais recentes primeiro

Cenário: Destaques (RN-30)
  Dado 6 produtos À venda e 1 Sem estoque mais novo que todos
  Quando peço GET /api/destaques
  Então recebo os 4 À venda mais recentes, do mais novo ao mais antigo
```

### Alternativo
```gherkin
Cenário: Menos de 4 relacionados não são completados (RN-29)
  Dado só 2 outros produtos À venda na categoria e vários em outras
  Então vejo só esses 2

Cenário: Nenhum relacionado (RN-29)
  Dado o único produto À venda da categoria
  Então a seção de relacionados não aparece

Cenário: Produto sem selo e sem subcategoria
  Então o cartão e a página não mostram espaço vazio para eles
```

### Exceção
```gherkin
Cenário: Produto Sem estoque, excluído ou inexistente (RN-17, RN-19, RN-28)
  Quando abro /produto/<id> de qualquer um deles, ou peço os relacionados dele
  Então a API responde 404 "nao_encontrado" com a mesma mensagem, sem nome, foto, preço ou outro dado do item
  E a tela mostra só "Produto não encontrado" e o caminho de volta ao catálogo

Cenário: Endereço com id que não é UUID
  Quando abro /produto/abc
  Então a tela mostra "Produto não encontrado" sem chamar a API

Cenário: Relacionado Sem estoque
  Dado um produto da mesma categoria Sem estoque
  Então ele nunca aparece nos relacionados

Cenário: Imagem do produto não carrega
  Quando o endereço da imagem falha
  Então o cartão e a página mostram "Imagem indisponível" e continuam utilizáveis
```

### Caos
```gherkin
Cenário: Falha ao carregar a página do produto (RF-CLI-06)
  Quando a API do produto responde 500 ou 503
  Então vejo a falha com "Tentar novamente", nunca "Produto não encontrado"

Cenário: Falha só nos relacionados
  Quando a API de relacionados falha e a do produto responde
  Então a página do produto aparece e a seção de relacionados some, sem mensagem enganosa

Cenário: Produto fica Sem estoque com a página aberta
  Quando recarrego
  Então vejo "Produto não encontrado"
```

## Definition of Ready
- [x] Regras citadas existem em `docs/regras-de-negocio.md`
- [x] Rotas `GET /api/produtos/{id}`, `/relacionados` e `/api/destaques` já estão no contrato, com 404
- [x] `appsec-security`: 404 idêntico para inexistente, excluído e Sem estoque (não revela existência, RN-19); id validado como UUID na borda

## Definition of Done
- [x] Testes escritos antes (vermelho) e agora verdes; sem regressão local
- [x] E2E `catalogo.spec.ts` verde em 15/12/2026 (celular, tablet e computador, axe WCAG A/AA)
- [x] Integração SQL (`test_catalogo_sql.py`): CI verde em 16/12/2026 com PostgreSQL (run 49742870221)
- [x] Autorrevisão `code-reviewer` sem apontamentos bloqueantes
- [x] Rastreabilidade atualizada
- [x] Laudo do `quality-auditor` (abaixo); fechamento depois do CI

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
| Critérios BDD × testes | Cartão, página, relacionados (4, menos de 4, nenhum, Sem estoque fora), destaques e 404 idêntico: `test_casos_de_uso_catalogo.py`, `test_api_catalogo.py`; tela (cartão, página, id inválido, imagem falha, 500/503, falha só nos relacionados, "Produto não encontrado" sem dados): `PaginaProduto.test.tsx` (inclui os testes do cartão); ponta a ponta: `catalogo.spec.ts` |
| Regras | RN-17, RN-19, RN-27 a RN-30 cobertas (RN-29: `test_mesma_categoria_principal_nao_segue_ligacao`, `test_menos_de_4_nao_completa_com_outras_categorias`) |
| Testes locais (orquestrador, 15/12/2026) | Backend 417 passaram, 55 pulados (integração SQL sem Postgres), cobertura 91,46% (mínimo 85%); `ruff check`, `ruff format`, `mypy --strict` limpos; `test_contrato_openapi.py` verde. Frontend: Vitest 268/268, lint, typecheck e build limpos |
| E2E (Chrome local, 15/12/2026) | 111 passaram e 6 pulados (pulos condicionais: teclado e passagem de ponteiro em celular e tablet) em celular, tablet e computador, com axe WCAG A/AA; inclui `catalogo.spec.ts` e a regressão dos Lotes 0 e 1A. O orquestrador corrigiu 4 seletores ambíguos/condição de corrida só nas specs |
| Revisão independente (`code-reviewer`) | Aprovado com ressalvas, sem bloqueantes; ressalvas corrigidas com teste antes |
| Contrato | `ordem` em `GET /api/produtos` (ADR-004 §3, aprovado) e `ligadas_ids` (ADR-005, aprovado) presentes no `openapi-v0.json`; nenhum `associada_a_id` restante. O 503 das rotas públicas não é declarado no contrato, por decisão do ADR-004 §2.1 |
| Pendente | CI verde em 16/12/2026 com PostgreSQL (run 49742870221) (`tests/integration/test_catalogo_sql.py`, inclusive o `EXPLAIN` do índice trigram) |
| Observações não bloqueantes | "Produto sem subcategoria" e "imagem falha" só têm teste no cartão; a página usa o mesmo `ImagemProduto` e um condicional simples para a subcategoria. "Excluído" (F12, Lote 2A) é coberto como inexistente |
| Correção de rastreabilidade | Frontmatter citava `CartaoProduto.test.tsx`, que não existe (os testes do cartão estão em `PaginaProduto.test.tsx`); removido |
