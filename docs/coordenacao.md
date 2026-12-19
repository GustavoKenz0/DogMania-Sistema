# Quadro de coordenação — Kenzo, ChatGPT e Claude

Atualizado em 19/12/2026 pelo Claude. Papéis e regras da parceria: [AGENTS.md](../AGENTS.md).

Este quadro mostra só o trabalho atual. O detalhe fica nos documentos ligados: regras em [regras-de-negocio.md](regras-de-negocio.md), arquitetura nos [ADRs](architecture/adrs/), planejamento e débitos no [backlog](backlog/backlog.md).

## Como usar

- O Claude atualiza o quadro no início e no fim de cada tarefa, no mesmo push do trabalho.
- O ChatGPT lê o quadro antes de propor algo. Mudanças sugeridas por ele entram pelo prompt que o Kenzo envia ao Claude.
- Tarefa com responsável é só dele. Para trocar, o Kenzo decide.
- Estados: `a fazer`, `em andamento`, `bloqueada`, `em revisão`. A tarefa concluída sai da lista e vira uma linha em "Concluídas recentes" (só as 5 últimas).

## Tarefas

| ID | Tarefa | Responsável | Estado | Referência |
|---|---|---|---|---|
| T-01 | Fechar as correções da varredura OWASP ZAP (cabeçalhos do Caddy, cache de `/assets`, prévia de imagem) | Claude | em andamento | F13 |
| T-02 | Repetir as varreduras ZAP pública e do painel na versão corrigida | Claude | bloqueada: o Docker precisa ser reiniciado | T-01 |
| T-03 | Corrigir as 11 pendências médias de acessibilidade | — | a fazer | [auditoria](backlog/auditoria-acessibilidade-2026-12-18.md) |
| T-04 | Reduzir o salto de layout (CLS) no catálogo e no produto | — | a fazer | [desempenho](backlog/desempenho-2026-12-18.md) |
| T-05 | Backend do Lote 2B: cadastro, edição e imagem | — | a fazer | [backlog](backlog/backlog.md), F09, F10, F13 |
| T-06 | Backend do Lote 2A: lista, estoque e exclusão | — | a fazer | [backlog](backlog/backlog.md), F08, F11, F12 |
| T-07 | Backend do Lote 2C: histórico e expurgo de 14 dias | — | a fazer | [backlog](backlog/backlog.md), F14 |
| T-08 | Lote 3: alertas, backup, VPS e roteiro de publicação | — | a fazer | [backlog](backlog/backlog.md), F15, F18 |

Ordem sugerida pelo Claude, ainda não aprovada pelo Kenzo: T-01, T-02, T-03 e T-04 no frontend; depois T-05, T-06, T-07 e T-08.

## Decisões recentes

Só decisões de trabalho. Decisão de regra ou de arquitetura vai para o documento oficial, e aqui fica o link.

| Data | Decisão | Quem |
|---|---|---|
| 19/12/2026 | Claude e ChatGPT trabalham juntos; contradições são questionadas antes de executar | Kenzo |
| 19/12/2026 | O repositório é a memória comum, com este quadro e o `AGENTS.md` | Kenzo |
| 19/12/2026 | O Claude consulta o Graphify antes de olhar o projeto e o atualiza depois de cada mudança | Kenzo |
| 15/12/2026 | Trabalho direto na `main`, sem branches nem PRs | Kenzo |

## Perguntas em aberto

| # | Pergunta | Para | Origem |
|---|---|---|---|
| P-01 | Quando o Docker pode ser reiniciado? Sem isso, T-02 não anda | Kenzo | Claude |
| P-02 | Razão social, CNPJ e canal de privacidade, para publicar a [política de privacidade](backlog/user-stories/US-L4-politica-de-privacidade.md) | Kenzo | Backlog |

## Concluídas recentes

| Data | Tarefa | Commit |
|---|---|---|
| 18/12/2026 | Desempenho da home no celular (RNF-05) | `c2cf19b` |
| 18/12/2026 | Auditoria de acessibilidade e correções de reflow e foco | `9a9c3a4` |
| 18/12/2026 | Regressão E2E em Edge, Chrome e Brave | `1c82717` |
