# Quadro de coordenação — Kenzo, ChatGPT e Claude

Atualizado em 29/12/2026 pelo Claude. Papéis e regras da parceria: [AGENTS.md](../AGENTS.md).

Este quadro mostra só o trabalho atual. O detalhe fica nos documentos ligados: regras em [regras-de-negocio.md](regras-de-negocio.md), arquitetura nos [ADRs](architecture/adrs/), planejamento e débitos no [backlog](backlog/backlog.md).

## Como usar

- O Claude atualiza o quadro no início e no fim de cada tarefa, no mesmo push do trabalho.
- O ChatGPT lê o quadro antes de propor algo. Mudanças sugeridas por ele entram pelo prompt que o Kenzo envia ao Claude.
- Tarefa com responsável é só dele. Para trocar, o Kenzo decide.
- Estados: `a fazer`, `em andamento`, `bloqueada`, `em revisão`. A tarefa concluída sai da lista e vira uma linha em "Concluídas recentes" (só as 5 últimas).

## Tarefas

| ID | Tarefa | Responsável | Estado | Referência |
|---|---|---|---|---|
| T-11 | Teste de carga antes do lançamento (RNF-05 a RNF-08, RN-42) | Claude | em andamento | [backlog, Lote 4](backlog/backlog.md) |
| T-12 | Hospedar na Vercel, sem VPS: protótipo e adaptações | Claude | em andamento: site no endereço da Vercel; limite de login no banco; backup diário com restauração conferida (22/12/2026). envio de foto testado e incluído no backup (23/12/2026). Até 6 fotos por produto, com envio automático ([ADR-013](architecture/adrs/ADR-013-varias-fotos-por-produto.md), 23/12/2026). Teto de 1.800 fotos em 31 dias publicado (24/12/2026). Domínio `dogmaniamaringa.com.br` ligado (29/12/2026). Falta: cadastrar os produtos e configurar o e-mail | [ADR-012](architecture/adrs/ADR-012-hospedagem-vercel.md) |
| T-02 | Repetir as varreduras ZAP pública e do painel na versão corrigida | Claude | a fazer: o Docker voltou em 19/12/2026 | [varredura ZAP](backlog/varredura-zap-2026-12-18.md) |
| T-03 | Corrigir as 11 pendências médias de acessibilidade | — | a fazer | [auditoria](backlog/auditoria-acessibilidade-2026-12-18.md) |
| T-04 | Reduzir o salto de layout (CLS) no catálogo e no produto | — | a fazer | [desempenho](backlog/desempenho-2026-12-18.md) |

Ordem sugerida pelo Claude, ainda não aprovada pelo Kenzo: T-02, T-03 e T-04.

## Decisões recentes

Só decisões de trabalho. Decisão de regra ou de arquitetura vai para o documento oficial, e aqui fica o link.

| Data | Decisão | Quem |
|---|---|---|
| 29/12/2026 | Ligar `dogmaniamaringa.com.br` ao site na Vercel | Kenzo |
| 28/12/2026 | Sábado: 08:30 às 12:30 (RN-35) | Kenzo |
| 28/12/2026 | Botão de pausa do carrossel fora da vista com mouse e toque; continua no foco do teclado (RNF-30) | Kenzo |
| 22/12/2026 | Hospedar na Vercel, no plano grátis e sem VPS por enquanto, com custo zero de hospedagem. Domínio comprado: `dogmaniamaringa.com.br`. Avisado de que os termos do plano não permitem uso comercial | Kenzo |
| 22/12/2026 | [ADR-012](architecture/adrs/ADR-012-hospedagem-vercel.md) aprovado, com aviso de falha do banco e da cópia em até 1 hora e metas de 3 s e 99,5% sem garantia | Kenzo |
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
| P-04 | A chave do bucket na VPS pode apagar todas as cópias. Retenção imutável no bucket, limpeza feita de fora ou aceitar o risco? | Kenzo | [ADR-010](architecture/adrs/ADR-010-alertas-backup-e-hospedagem.md), 2.6 |

## Dependências externas da publicação

Só o Kenzo pode contratar ou criar; nada foi contratado. Detalhe no [roteiro](operacao/publicacao.md) e na [comparação de preços](operacao/hospedagem-precos.md).

| Item | Estado |
|---|---|
| Domínio `dogmaniamaringa.com.br` | ligado à Vercel em 29/12/2026, com HTTPS |
| Contas na Vercel, no Neon e na Backblaze (se o ADR-012 for aprovado) | não configurado |
| Conta no Resend com SPF e DKIM no domínio, e o destino dos alertas | não configurado |
| Bucket do backup, chave e senha do restic guardada fora do servidor | não configurado |
| Monitor externo de 1 minuto | não configurado |
| Papéis do banco sem superusuário (tarefa de código, antes da publicação) | a fazer |

## Concluídas recentes

| Data | Tarefa | Commit |
|---|---|---|
| 28/12/2026 | T-13: ajustes visuais pedidos pelo Kenzo no menu, nos filtros do catálogo e no carrossel (F01, F02, F04) | `b3cfd60` |
| 22/12/2026 | T-10: lista admin de categorias de 84 para 4 consultas ([ADR-011](architecture/adrs/ADR-011-contagem-agrupada-de-produtos.md)) | `35fe361` |
| 22/12/2026 | T-09: CI da `main` verde de novo (Trivy, E2E em 320 px, pip-audit) | `fff0ed1` |
| 22/12/2026 | T-08: alertas, monitor, backup, ensaio de restauração e roteiros (nada publicado) | `cfb1d9d` |
| 21/12/2026 | T-07: backend do histórico e expurgo de 14 dias (worker) | `3ae1717` |
