---
id: US-F03
title: "Categorias e subcategorias"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "1C"
regras: ["RN-09", "RN-10", "RN-12", "RN-24", "RN-25", "RN-37", "RN-38", "RN-39", "RN-45"]
requisitos: ["RF-CLI-02", "RF-CLI-04", "RF-ADM-NOV-01", "RNF-20"]
tags: [categorias, taxonomia, painel, auditoria]
ports: ["[[ListarCategoriasPort]]", "[[GerirCategoriasPort]]", "[[CategoriaRepositoryPort]]", "[[ProdutoRepositoryPort]]", "[[AuditoriaPort]]", "[[UnitOfWorkPort]]", "[[RelogioPort]]"]
classes: ["[[Categoria]]", "[[Subcategoria]]", "[[NomeCategoria]]", "[[NomeSubcategoria]]", "[[RegistroAuditoria]]", "[[classificacao]]"]
tables: ["[[categorias]]", "[[subcategorias]]", "[[ligacoes_subcategorias]]", "[[registros_auditoria]]"]
tests: ["[[test_classificacao.py]]", "[[test_entidades.py]]", "[[test_taxonomia.py]]", "[[test_casos_de_uso_categorias.py]]", "[[test_repositorio_categorias_memoria.py]]", "[[test_categorias_sql_erros.py]]", "[[test_migracao_0001_congelada.py]]", "[[test_api_categorias.py]]", "[[test_categorias_sql.py]]", "[[test_migracao_e_semente.py]]", "[[test_esquema_sem_divergencia.py]]", "[[TelaCategorias.test.tsx]]", "[[categorias-admin.spec.ts]]"]
---

# US-F03 — Categorias e subcategorias

**Como** administrador da Dogmania, **quero** criar, renomear e excluir categorias e subcategorias pelo painel principal e marcar em quais outras subcategorias cada uma também aparece, **para** manter o menu, os filtros e o cadastro de produtos organizados sem cadastrar o mesmo produto duas vezes (RN-10, RN-12). **Como** visitante, **quero** ver as categorias cadastradas, na ordem do menu, com as subcategorias de cada uma (RN-24, RN-25).

Decisões técnicas e a mudança de contrato das ligações: [ADR-005](../../architecture/adrs/ADR-005-categorias.md) (aprovado em 15/12/2026).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Visitante consulta a taxonomia (RN-24, RN-25)
  Quando chamo GET /api/categorias sem conta
  Então recebo as 8 categorias iniciais na ordem do menu, com as 73 subcategorias
  E "Cães › Ração" traz ligadas_ids = ["Rações › Ração para cães"] e vice-versa

Cenário: Criar categoria (RN-10)
  Dado uma sessão administrativa com o X-CSRF-Token
  Quando crio a categoria "  Répteis  "
  Então recebo 201 com nome "Répteis", ordem 9 e sem subcategorias
  E um registro de auditoria "criacao" com a conta, antes vazio e depois {"nome": "Répteis"}
  E o catálogo público já mostra "Répteis"

Cenário: Renomear categoria atualiza a classificação dos produtos (RN-10)
  Dado um produto em "Cães › Ração"
  Quando renomeio "Cães" para "Cachorros"
  Então o produto continua na mesma categoria (aponta para o id) e aparece com o novo nome
  E a auditoria guarda antes {"nome": "Cães"} e depois {"nome": "Cachorros"}

Cenário: Criar subcategoria com várias ligações (RN-12)
  Quando crio "Higiene › Perfumes" ligada a "Cães › Beleza e Limpeza" e "Gatos › Beleza e Limpeza"
  Então recebo 201 e as duas aparecem em ligadas_ids de "Perfumes"
  E "Perfumes" aparece em ligadas_ids de cada uma delas
  E há um registro de criação e um registro por ligação criada, todos na mesma transação

Cenário: Editar substitui o conjunto de ligações (RN-12)
  Dado "Rações › Ração para cães" ligada a "Cães › Ração"
  Quando edito com ligadas_ids = ["Gatos › Ração"]
  Então a ligação com "Cães › Ração" é desfeita e a com "Gatos › Ração" é criada
  E cada uma gera seu registro com {"ligada_a": ...} em antes/depois

Cenário: Excluir categoria sem produtos (RN-10)
  Quando confirmo a exclusão de "Rações"
  Então recebo 204, ela some do menu e as ligações das suas subcategorias são desfeitas

Cenário: Gestão pelo painel principal (RN-10)
  Dado que estou no painel
  Quando clico em "Categorias e subcategorias"
  Então abro /dogmania-painel/categorias, dentro da área protegida
```

### Alternativo
```gherkin
Cenário: Renomear mudando só maiúsculas e minúsculas
  Quando renomeio "Cães" para "CÃES"
  Então a mudança é aceita (o nome único é a própria categoria)

Cenário: Mesmo nome de subcategoria em categorias diferentes
  Quando crio "Rações › Ração"
  Então é aceito (a unicidade vale dentro da categoria)

Cenário: Ligação dentro da mesma categoria (ADR-005 2.2)
  Quando crio "Cães › Ração Úmida" ligada a "Cães › Ração"
  Então é aceito; só a autoligação é proibida

Cenário: Desfazer a ligação pelo outro lado
  Quando edito "Cães › Ração" sem ligações
  Então "Rações › Ração para cães" também deixa de estar ligada (a ligação é uma só)

Cenário: Excluir subcategoria cuja ligada tem produtos
  Dado um produto cadastrado em "Rações › Ração para cães"
  Quando excluo "Cães › Ração", que não tem produtos próprios
  Então a exclusão é aceita e o produto continua em "Rações › Ração para cães"

Cenário: Edição simultânea (RN-45)
  Quando a conta da loja renomeia "Cães" para "Cachorros" e o dono, logo depois, para "Cães e Filhotes"
  Então vale "Cães e Filhotes" e há dois registros, cada um com a sua conta e os valores antes e depois

Cenário: Cancelar no painel
  Quando abro renomear ou excluir e clico em "Cancelar"
  Então nada é enviado ao servidor
```

### Exceção
```gherkin
Cenário: Nome inválido (RN-10)
  Quando envio nome vazio, só espaços, 1 caractere, mais de 80, ou "Todos" (qualquer caixa) para categoria
  Então recebo 422 com o campo "nome" e nada é gravado nem auditado

Cenário: Nome repetido sem diferenciar caixa (RN-10)
  Quando crio a categoria "GATOS" ou a subcategoria "Cães › ração"
  Então recebo 409 "categoria_duplicada" / "subcategoria_duplicada"

Cenário: Excluir categoria com produtos (RN-10)
  Dado 2 produtos em "Cães"
  Quando peço a exclusão
  Então recebo 409 "categoria_com_produtos" com "A categoria tem 2 produtos vinculados. Mova os produtos para outra categoria antes de excluir."
  E o painel já mostra a quantidade e não oferece o botão de confirmar

Cenário: Excluir subcategoria com produtos (RN-10)
  Dado 1 produto em "Cães › Ração"
  Então recebo 409 "subcategoria_com_produtos" com "1 produto vinculado" e o pedido de mover para outra subcategoria

Cenário: Ligação inválida (ADR-005)
  Quando envio ligadas_ids com id inexistente, a própria subcategoria ou mais de 50 ids
  Então recebo 422 com o campo "ligadas_ids" e nada muda

Cenário: Item inexistente ou de outra categoria (anti-IDOR)
  Quando edito ou excluo "Cães › Ração" pelo caminho de "Rações", ou uso um id inexistente
  Então recebo 404 e nada é auditado

Cenário: Sem sessão ou sem CSRF (RN-39)
  Quando chamo qualquer rota /api/admin/categorias sem sessão
  Então recebo 401
  Quando faço uma escrita sem o X-CSRF-Token correto
  Então recebo 403 e nada é gravado

Cenário: Sessão perdida no painel
  Quando uma leitura ou escrita recebe 401
  Então o painel volta ao login com "Sua sessão expirou. Entre de novo." e esconde os dados
```

### Caos
```gherkin
Cenário: Banco fora do ar
  Quando leio ou gravo categorias com o banco indisponível
  Então recebo 503 "servico_indisponivel"; o painel mostra "indisponível", nunca lista vazia

Cenário: Falha ao confirmar a transação (RNF-20)
  Quando o commit falha depois da exclusão e da auditoria
  Então nada fica gravado: nem a exclusão, nem as ligações desfeitas, nem a auditoria

Cenário: Duas gravações simultâneas com o mesmo nome
  Quando duas contas criam "Répteis" ao mesmo tempo
  Então o índice único do banco recusa a segunda e ela recebe 409, não 500

Cenário: Alguém excluiu o item enquanto eu editava
  Quando salvo a edição de uma categoria que não existe mais
  Então o painel avisa que o item não existe mais e relê a lista

Cenário: Resultado incerto (502/504 depois do envio)
  Então o painel não afirma sucesso: relê a lista e pede para conferir antes de repetir

Cenário: Duas contas editam a taxonomia ao mesmo tempo (RN-38, RN-45)
  Dado que uma conta leu a categoria "Cães" antes de outra criar "Mochilas" nela
  Quando a primeira grava a sua mudança
  Então "Mochilas" continua existindo, as escritas acontecem uma de cada vez e cada uma tem o seu registro de auditoria

Cenário: Produto cadastrado entre a contagem e a exclusão
  Quando a exclusão chega ao banco e a subcategoria já tem produto
  Então recebo 409 "Mova os produtos para outra subcategoria antes de excluir", não 503

Cenário: Resultado só depois da confirmação (RN-37)
  Enquanto o servidor não confirma a criação
  Então o botão mostra "Criando…" desabilitado e a nova categoria não aparece na lista
```

## Definition of Ready
- [x] Regras citadas existem em `docs/regras-de-negocio.md` v2.1; limites técnicos (80 caracteres, 50 ligações) no ADR-002 2.5 e ADR-005
- [x] Contrato: rotas e códigos do v0 mantidos; troca de `associada_a_id` por `ligadas_ids` aprovada pelo `tech-lead` (ADR-005, 15/12/2026)
- [x] `tech-lead`: portas de entrada novas (`ListarCategoriasPort`, `GerirCategoriasPort`) e reaproveitamento das portas de saída do Lote 0; `classificacao.py` como ponto único de leitura das ligações (contrato com o Lote 1B)
- [x] `appsec-security` (STRIDE): **S** — toda rota admin passa por `require_admin` (sessão no servidor); **T** — escritas exigem CSRF; ids cruzados (subcategoria de outra categoria) dão 404; entrada validada por Pydantic (`extra="forbid"`, `maxLength`, `maxItems`) e pelo domínio; **R** — auditoria com conta, antes/depois, na mesma transação; **I** — erros sem detalhe interno, 503 genérico; **D** — no máximo 50 ligações e 80 caracteres; **E** — nenhum papel extra (RN-03). Sem dado pessoal (LGPD não se aplica)

## Definition of Done
- [x] Testes escritos antes (vermelho confirmado) e agora verdes; sem regressão local
- [x] Autorrevisão `code-reviewer` sem apontamentos bloqueantes (ver laudo)
- [x] Revisão independente (`code-reviewer`, 15/12/2026): reprovado por 1 bloqueante, corrigido (ver laudo)
- [x] Auditoria de DoD (`quality-auditor`) após a correção (16/12/2026, abaixo)
- [x] Rastreabilidade (linha F03) e checklist do `plano-funcionalidades.md` atualizados
- [x] Integração SQL (`test_categorias_sql.py`, `test_migracao_e_semente.py`, `test_esquema_sem_divergencia.py`): CI verde em 16/12/2026 com PostgreSQL (run 49742870221)
- [x] E2E `categorias-admin.spec.ts` verde em 15/12/2026 (celular, tablet e computador, axe WCAG A/AA)
- [x] Teste de tela do cenário "Resultado incerto (502/504 depois do envio)" (lacuna do laudo de 16/12/2026, fechada)
- [x] RF-COM-04: cada gravação confirmada avisa as outras abas com `avisarMudancaCatalogo("categorias")` (lacuna do laudo de 16/12/2026, fechada)
- [ ] Laudo final do `quality-auditor` após o CI

## Laudo parcial (`quality-auditor`, 15/12/2026)

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | `test_classificacao.py` (import de `ligar`), `test_casos_de_uso_categorias.py` (módulo ausente), `test_api_categorias.py` (26 de 43 falharam com 501) e `TelaCategorias.test.tsx` (24 de 24) falharam antes da implementação |
| Backend local | 383 passaram, 47 pulados (integração sem PostgreSQL); `use_cases/categorias.py`, `ports/inbound/categorias.py` e `domain/classificacao.py` com 100%; total 91% (mínimo 85%) |
| `ruff check`, `ruff format --check`, `mypy` | Limpos |
| Contrato | Só a troca aprovada no ADR-005; `openapi-v0.json` e `esquema.d.ts` regerados; `test_contrato_openapi.py` verde |
| Frontend | Vitest 243 testes (24 do F03), lint, typecheck e build verdes |
| Revisão (`code-reviewer`) | SRP: domínio (`ligar`/`desligar`, unicidade), caso de uso (transação, auditoria) e adaptadores separados; DIP mantido (casos de uso só conhecem portas). Corrigido na revisão: inserção das ligações com `ON CONFLICT DO NOTHING` (gravação simultânea) e tradução do índice único para 409. Não bloqueante: contagens da lista admin com uma consulta por item (ADR-005 2.6) |
| Pendências | Integração SQL e E2E não rodados aqui (sem PostgreSQL; Playwright fica para o orquestrador). "Legado" de subcategoria no formulário de produto é do F10 (Lote 2B) |

## Revisão independente (`code-reviewer`, 15/12/2026): reprovado por 1 bloqueante, corrigido

| Apontamento | Correção (teste antes) |
| --- | --- |
| **Bloqueante:** escrita com dados antigos apagava ou desfazia, sem auditoria, o que outra conta gravou | Trava `pg_advisory_xact_lock(2026121503)` via `bloquear_para_escrita()` antes do `listar()` em toda escrita; `salvar` não destrutivo (só diferenças das ligações); `remover_subcategoria` explícito (ADR-005 2.7). Testes: `TestSerializacaoDasEscritas`, `test_repositorio_categorias_memoria.py`, `TestEscritaConcorrente` (integração, duas conexões) |
| Sug. 1: migração 0003 sobre dados reais | `TestMigracao0003`: 0002 com par recíproco e ligação extra → 0003 → volta 1 → sobe |
| Sug. 2: 0001 dependia do domínio | Semente congelada na 0001; `test_migracao_0001_congelada.py` prova resultado idêntico; docstring de `ligacoes_iniciais()` corrigida |
| Sug. 3: tradução por texto do erro; FK virava 503 | `traduzir_violacao` usa `diag.constraint_name`; FK de produtos ao excluir → 409 "Mova os produtos" (`test_categorias_sql_erros.py`) |
| Sug. 4: limite de 50 só na entrada | Invariante em `ligar` nas duas pontas, sem repetidos; renomear com 50 ligações recebidas não dá 422 |
| Sug. 5: `ValueError` no domínio | `ItemNaoEncontrado("subcategoria")` |
| Sug. 7: Enter no filtro enviava; erro de ligações mudo | Enter no filtro não envia; erro com `role="alert"` referenciado no `aria-describedby` do grupo |
| Sug. 8: confirmação da categoria incompleta; foco perdido | Confirmação diz quantas subcategorias e ligações vão junto; depois de gravar o foco vai para o aviso (ou para o título, em erro) |

Resultados locais após a correção: backend 417 passaram, 55 pulados (integração sem PostgreSQL), cobertura 91,46%; `mypy`, `ruff check` e `ruff format --check` limpos; frontend Vitest 268 (28 do F03), lint e typecheck verdes. Contrato OpenAPI sem mudança. "Executar integração e regressão" segue pendente (CI com PostgreSQL).

## Laudo (`quality-auditor`, 16/12/2026): em revisão — falta 1 teste e o CI

| Verificação | Resultado |
| --- | --- |
| Critérios BDD × testes | 29 de 30 cenários com teste. Domínio e casos de uso: `test_classificacao.py`, `test_casos_de_uso_categorias.py` (inclui `TestSerializacaoDasEscritas`, `test_edicao_simultanea_vale_a_ultima_e_audita_as_duas`, `test_falha_ao_confirmar_nao_grava_nada`), `test_repositorio_categorias_memoria.py`, `test_categorias_sql_erros.py`; API (401/403/404/409/422/503, taxonomia 8 × 73): `test_api_categorias.py`; tela: `TelaCategorias.test.tsx`; banco: `test_categorias_sql.py` (CI); ponta a ponta: `categorias-admin.spec.ts` |
| **Lacuna** | Cenário de caos "Resultado incerto (502/504 depois do envio)": o código existe (`acoes.ts`, `desfechoDoErro` → `MENSAGEM_INCERTO` e releitura), mas nenhum teste exercita esse ramo na tela; `cliente.test.ts` só prova que o `ErroApi` vem com `incerto = true`. Falta um teste em `TelaCategorias.test.tsx` (POST ou PUT com 502/504 → lista relida, aviso "confira antes de repetir", nada afirmado como salvo). Não bloqueia o código; impede o `implemented` |
| Regras | RN-09, RN-10, RN-12 (ligações nos dois sentidos, auditoria por ligação, exclusão desfaz ligações), RN-24, RN-25, RN-37 ("Criando…" e só depois da confirmação), RN-38 (auditoria na mesma transação), RN-39 (401/403) e RN-45 (última vence, duas auditorias) cobertas |
| Testes locais (orquestrador, 15/12/2026) | Backend 417 passaram, 55 pulados, cobertura 91,46%; `ruff`, `ruff format`, `mypy --strict` limpos; contrato verde. Frontend: Vitest 268/268, lint, typecheck e build limpos |
| E2E (15/12/2026) | `categorias-admin.spec.ts` verde nos três aparelhos, com axe WCAG A/AA; regressão dos Lotes 0 e 1A verde |
| Revisão independente | Reprovado por 1 bloqueante (perda de gravação concorrente), corrigido com `pg_advisory_xact_lock(2026121503)`, `salvar` não destrutivo e `remover_subcategoria`; conferido no código (`TRAVA_ESCRITA_TAXONOMIA`, `bloquear_para_escrita` nas portas e nos dois adaptadores) |
| ADR-005 × código × contrato | ADR aprovado; `ligadas_ids` (até 50) em `SubcategoriaEntrada`, `SubcategoriaPublica` e `SubcategoriaAdmin` no `openapi-v0.json`; nenhum `associada_a_id` fora das migrações |
| Pendente | CI verde em 16/12/2026 com PostgreSQL (run 49742870221) (`test_categorias_sql.py` com `TestEscritaConcorrente` e `TestMigracao0003`, `test_migracao_e_semente.py`, `test_esquema_sem_divergencia.py`) e o teste da lacuna acima |
| Observação (RF-COM-04) | A tela de categorias não chama `avisarMudancaCatalogo("categorias")` depois de gravar: outras abas só veem a categoria nova ao recarregar. O ADR-006 atribui a chamada aos Lotes 2; registrar no backlog (#debito-tecnico) ou ligar já, pois as escritas de categoria existem desde o 1C |

### Lacunas do laudo de 16/12/2026: fechadas

| Lacuna | Fechamento (teste antes) |
| --- | --- |
| Cenário "Resultado incerto (502/504 depois do envio)" sem teste de tela | `TelaCategorias.test.tsx`: POST com 502 e PUT com 504 → a lista é relida (2º `GET`), aparece `MENSAGEM_INCERTO`, nenhum aviso de sucesso e nenhum aviso entre abas. O código já existia; o teste passou na primeira execução |
| RF-COM-04: gravação confirmada não avisava as outras abas | `TelaCategorias.tsx` chama `avisarMudancaCatalogo("categorias")` (assinatura de `canalCatalogo.ts` inalterada) só depois de cada gravação confirmada: criar, renomear e excluir categoria; criar, editar e excluir subcategoria. Falha (409) e resultado incerto não avisam. O teste espiona o aviso e falhou antes da mudança (0 chamadas) |

Resultados locais (16/12/2026): Vitest 271/271 em 21 arquivos (31 do F03), `npm run lint` e `npm run typecheck` verdes. Integração e regressão: CI verde em 16/12/2026 com PostgreSQL (run 49742870221).

## T-10 (22/12/2026): consultas da lista admin

A lista do painel fazia 84 consultas, uma contagem por categoria e por subcategoria; agora faz 4, e o número não cresce com os itens. Contagens e regras de classificação iguais. Causa, medição e testes na [ADR-011](../../architecture/adrs/ADR-011-contagem-agrupada-de-produtos.md). Backend: 807 testes verdes com PostgreSQL.
