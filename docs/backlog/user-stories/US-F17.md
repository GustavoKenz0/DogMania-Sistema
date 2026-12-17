---
id: US-F17
title: "Erros, atualização e rotas"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "1D"
regras: ["RN-26", "RN-37", "RN-48"]
requisitos: ["RF-CLI-09", "RF-NAV-01", "RF-COM-04", "RNF-29"]
tags: [estados, erros, sincronizacao, rotas, frontend]
ports: []
classes: ["[[useRecurso]]", "[[TelaComRecurso]]", "[[ErroApi]]", "[[canalCatalogo]]", "[[useMudancasCatalogo]]", "[[filtrosCatalogo]]"]
tables: []
tests: ["[[useRecurso.test.tsx]]", "[[TelaComRecurso.test.tsx]]", "[[EstadosDaTela.test.tsx]]", "[[cliente.test.ts]]", "[[canalCatalogo.test.ts]]", "[[filtrosCatalogo.test.ts]]", "[[home-navegacao.spec.ts]]"]
---

# US-F17 — Erros, atualização e rotas

**Como** visitante ou administrador, **quero** que cada tela diga com clareza se está carregando, se deu certo, se está vazia, se falhou ou se o serviço está fora do ar, e que mudanças confirmadas apareçam nas outras abas, **para** nunca confundir falha com "não há produtos" nem repetir uma ação sem querer.

Base do Lote 0 (`useRecurso`, `TelaComRecurso`, `cliente.ts`) reforçada aqui. Decisões: [ADR-006](../../architecture/adrs/ADR-006-navegacao-e-home.md).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Cinco estados distintos
  Então toda tela que usa TelaComRecurso mostra carregando (status), sucesso, vazio (status),
  falha (alert com "Tentar novamente") ou indisponível (alert "fora do ar" com "Tentar novamente")

Cenário: Mudança confirmada chega às outras abas (RF-COM-04)
  Dado duas abas abertas
  Quando uma tela avisa "categorias" mudou depois da confirmação do servidor
  Então a outra aba recarrega as categorias do cabeçalho uma única vez
  E enquanto relê, o menu, os destaques e a lista do catálogo atuais continuam na tela (S7)
  E se a releitura falhar, os dados ficam com aviso de que podem estar desatualizados e nova tentativa

Cenário: Catálogo aberto se atualiza sozinho (RF-COM-04, 3º critério — 17/12/2026)
  Dado o catálogo aberto com filtros, ordem e página no endereço e a aba visível
  Quando passam 60 segundos desde a última resposta
  Então os produtos são relidos com os mesmos parâmetros, o endereço não muda
  E a lista atual continua na tela até a resposta chegar
  E uma falha mantém a lista com o aviso de disponibilidade não confirmada ("pode estar desatualizada") e "Tentar novamente", nunca lista vazia nem lista confirmada
  E com a aba oculta não há consulta; ao voltar, relê uma vez se o intervalo já passou
```

### Alternativo
```gherkin
Cenário: Falha com ação extra
  Dado uma falha na home
  Então além de "Tentar novamente" a tela oferece contato com a loja (RF-CLI-01, RF-CLI-09)

Cenário: Mesma aba também é avisada
  Quando o painel avisa uma mudança
  Então os ouvintes da própria aba também recebem o aviso (painel atualizado sem recarregar)
```

### Exceção
```gherkin
Cenário: Erro não vira vazio
  Dado a API responde 500
  Então a tela mostra falha, nunca "nenhum produto"

Cenário: Resultado ambíguo de alteração
  Dado um POST, PUT ou DELETE que cai por rede ou recebe 502/504
  Então o ErroApi vem com incerto = true, para a tela verificar o estado antes de repetir
  E um GET que falha ou um 503 (pedido recusado antes de rodar) vem com incerto = false

Cenário: Parâmetro inválido no endereço
  Dado categoria ou subcategoria que não é UUID, ou busca acima de 100 caracteres
  Então o valor inválido é descartado ou cortado, sem erro para o visitante
```

### Caos
```gherkin
Cenário: Aviso duplicado
  Dado o mesmo aviso entregue duas vezes (BroadcastChannel e evento storage)
  Então o ouvinte reage só uma vez

Cenário: Navegador sem BroadcastChannel
  Então o aviso usa o evento storage do localStorage
  E sem nenhum dos dois o aviso não quebra a tela

Cenário: Aviso malformado de outra origem do mesmo site
  Dado uma mensagem sem tipo conhecido
  Então ela é ignorada
```

## Definition of Ready
- [x] Regras e requisitos existem (RF-CLI-09, RF-NAV-01, RF-COM-04); RN-37 continua com o Lote 2A.
- [x] Sem mudança de contrato; o `incerto` é só do cliente HTTP.
- [x] `appsec-security`: o aviso entre abas leva só `{id, tipo, em}` (nenhum dado de produto ou sessão); mensagens de tipo desconhecido são descartadas; a recarga sempre lê do servidor.
- [x] `tech-lead`: utilitário pequeno para os Lotes 2 (ADR-006, seção "Sincronização").

## Definition of Done
- [x] Testes escritos antes (vermelho) e agora verdes no Vitest
- [x] E2E executado pelo orquestrador (aba dupla e estados no `home-navegacao.spec.ts`): verde em 15/12/2026
- [x] Autorrevisão `code-reviewer` sem apontamento bloqueante aberto
- [x] Rastreabilidade atualizada
- [x] Laudo do `quality-auditor` (16/12/2026, abaixo); fechamento depois do CI do commit

## Laudo parcial (`quality-auditor`, Lote 1D — F01, F02, F17, 15/12/2026)

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | 14 testes novos falhando em arquivos existentes (`cliente`, estados, rotas diretas) e 9 arquivos de teste novos sem módulo a importar, antes de qualquer código de produção |
| Vitest | Suíte inteira do frontend: 21 arquivos, 254 testes verdes (inclui os testes dos Lotes 1B e 1C presentes na árvore) |
| `npm run lint`, `npm run typecheck`, `npm run build` | Limpos |
| Cobertura dos cenários BDD | Caminho feliz, alternativo, exceção e caos das três histórias com teste de componente ou unitário; carrossel com relógio simulado; aba dupla com canal simulado |
| E2E | `frontend/e2e/home-navegacao.spec.ts` escrito (celular, tablet, computador, axe WCAG A/AA, aba dupla, 320 px), **não executado neste lote**: fica para o orquestrador |
| Contrato | Sem mudança; respostas simuladas já com `ligadas_ids` (ADR-005) |
| Revisão (`code-reviewer`) | Autorrevisão; 3 apontamentos corrigidos: foco vindo de clique prendia a pausa do carrossel; botão de ação do banner perdia a cor para `.botao` (ordem do CSS); dados de loja repetidos no atalho do mapa |
| Revisão independente (15/12/2026) | 1 bloqueante (B1: foco caía no `<body>` ao trocar de banner pelas setas ou deslize) e sugestões S1–S6, S8, S10 e S12 corrigidos com teste antes (10 testes novos ou alterados vermelhos antes do código, mais 10 testes antigos do carrossel vermelhos só pela troca do seletor para "slide"; todos verdes depois). Sobre a S12: pela fórmula WCAG 2.x, #f6b40e sobre #13297a dá 7,04:1; o comentário agora diz 7,04:1 com a fórmula |
| Pendências da revisão | S7 (manter os dados enquanto relê após aviso de outra aba) e S9 (pedido repetido de `/api/loja`, decisão do Lote 4), registradas no ADR-006, seção 2.6 |
| Pendente | E2E e regressão (`fundacao.spec.ts`, `acesso-admin.spec.ts`) pelo orquestrador; atualização periódica do catálogo (RF-COM-04, 3º critério) fica com a página do catálogo — feita em 17/12/2026 (ADR-006 §2.7) |

## Laudo (`quality-auditor`, Lote 1D — F01, F02, F17, 16/12/2026): aprovado (falta só o CI do commit)

| Verificação | Resultado |
| --- | --- |
| Critérios BDD × testes (F17) | Todos os 10 cenários com teste: cinco estados e ações extras: `TelaComRecurso.test.tsx`, `EstadosDaTela.test.tsx`, `useRecurso.test.tsx`; `incerto` em POST/PUT/DELETE por rede, 502 e 504, e não em GET/503: `cliente.test.ts`; parâmetros inválidos: `filtrosCatalogo.test.ts`; aviso entre abas, duplicado, sem BroadcastChannel, malformado: `canalCatalogo.test.ts`, `Cabecalho.test.tsx`, `PaginaInicial.test.tsx`; aba dupla real: `home-navegacao.spec.ts` |
| Testes locais (15/12/2026) | Vitest 268/268; lint, typecheck e build limpos; backend inalterado pelo 1D |
| E2E (15/12/2026) | 111 passaram e 6 pulados (3 testes de teclado/ponteiro pulados em celular e tablet), axe WCAG A/AA sem violações; regressão dos Lotes 0 e 1A incluída |
| Revisão independente | 1 bloqueante (B1, foco no carrossel) corrigido; S7 e S9 registradas no ADR-006 §2.6 |
| Contrato | Sem mudança; respostas simuladas com `ligadas_ids` (ADR-005) |
| ADR-006 | Coerente com o código (`filtrosCatalogo.ts`, `linksDaLoja.ts`, `canalCatalogo.ts`, `ErroApi.incerto`), mas ainda `status: proposto`: o `tech-lead` deve aprovar antes do commit |
| Pendências fora do lote (RF-COM-04, não bloqueantes) | (1) Nenhuma tela chama `avisarMudancaCatalogo` ainda: a tela de categorias do 1C grava sem avisar as outras abas (o E2E envia o aviso direto pelo canal). (2) A atualização periódica do catálogo aberto (3º critério) foi passada ao 1B ou ao Lote 4 pelo ADR-006, mas o ADR-004 não a assumiu: hoje não tem dono. Registrar as duas no backlog (#debito-tecnico) |
| Pendente | Só a confirmação do CI do commit (F01 depende também da integração SQL dos destaques; ver US-F01) |
