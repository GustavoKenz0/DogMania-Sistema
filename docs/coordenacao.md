# Quadro de coordenação — Kenzo, ChatGPT e Claude

Atualizado em 20/12/2026 pelo Claude. Papéis e regras da parceria: [AGENTS.md](../AGENTS.md).

Este quadro mostra só o trabalho atual. O detalhe fica nos documentos ligados: regras em [regras-de-negocio.md](regras-de-negocio.md), arquitetura nos [ADRs](architecture/adrs/), planejamento e débitos no [backlog](backlog/backlog.md).

## Como usar

- O Claude atualiza o quadro no início e no fim de cada tarefa, no mesmo push do trabalho.
- O ChatGPT lê o quadro antes de propor algo. Mudanças sugeridas por ele entram pelo prompt que o Kenzo envia ao Claude.
- Tarefa com responsável é só dele. Para trocar, o Kenzo decide.
- Estados: `a fazer`, `em andamento`, `bloqueada`, `em revisão`. A tarefa concluída sai da lista e vira uma linha em "Concluídas recentes" (só as 5 últimas).

## Tarefas

| ID | Tarefa | Responsável | Estado | Referência |
|---|---|---|---|---|
| T-02 | Repetir as varreduras ZAP pública e do painel na versão corrigida | Claude | a fazer: o Docker voltou em 19/12/2026 | [varredura ZAP](backlog/varredura-zap-2026-12-18.md) |
| T-03 | Corrigir as 11 pendências médias de acessibilidade | — | a fazer | [auditoria](backlog/auditoria-acessibilidade-2026-12-18.md) |
| T-04 | Reduzir o salto de layout (CLS) no catálogo e no produto | — | a fazer | [desempenho](backlog/desempenho-2026-12-18.md) |
| T-07 | Backend do Lote 2C: histórico e expurgo de 14 dias | — | a fazer | [backlog](backlog/backlog.md), F14 |
| T-08 | Lote 3: alertas, backup, VPS e roteiro de publicação | — | a fazer | [backlog](backlog/backlog.md), F15, F18 |

Ordem sugerida pelo Claude, ainda não aprovada pelo Kenzo: T-02, T-03, T-04, T-07 e T-08.

## Decisões recentes

Só decisões de trabalho. Decisão de regra ou de arquitetura vai para o documento oficial, e aqui fica o link.

| Data | Decisão | Quem |
|---|---|---|
| 19/12/2026 | Imagem antiga inválida: o produto continua à venda, sem foto ([ADR-008](architecture/adrs/ADR-008-cadastro-e-imagens.md)) | Kenzo |
| 19/12/2026 | Claude e ChatGPT trabalham juntos; contradições são questionadas antes de executar | Kenzo |
| 19/12/2026 | O repositório é a memória comum, com este quadro e o `AGENTS.md` | Kenzo |
| 19/12/2026 | O Claude consulta o Graphify antes de olhar o projeto e o atualiza depois de cada mudança | Kenzo |
| 15/12/2026 | Trabalho direto na `main`, sem branches nem PRs | Kenzo |

## Perguntas em aberto

| # | Pergunta | Para | Origem |
|---|---|---|---|
| P-02 | Razão social, CNPJ e canal de privacidade, para publicar a [política de privacidade](backlog/user-stories/US-L4-politica-de-privacidade.md) | Kenzo | Backlog |
| P-03 | Produto excluído perde a chave de idempotência: um reenvio tardio do mesmo cadastro o recriaria. Aceitar o risco ou guardar as chaves usadas (migração e ADR)? | Kenzo | [ADR-008](architecture/adrs/ADR-008-cadastro-e-imagens.md), seção 4 |

## Concluídas recentes

| Data | Tarefa | Commit |
|---|---|---|
| 20/12/2026 | T-06: backend da lista, da disponibilidade e da exclusão de produto | `9ea18c9` |
| 20/12/2026 | T-05: backend do cadastro, da edição e da imagem de produto | `68d8180` |
| 19/12/2026 | T-01: correções da varredura OWASP ZAP | `5435d8f` |
| 18/12/2026 | Desempenho da home no celular (RNF-05) | `c2cf19b` |
| 18/12/2026 | Auditoria de acessibilidade e correções de reflow e foco | `9a9c3a4` |
