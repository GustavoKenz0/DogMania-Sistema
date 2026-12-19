# DogMania — instruções para agentes

Leia antes de qualquer trabalho neste repositório:

1. **Regras da squad:** `.agents/rules/agent_orchestration.md` (sempre ativas). Papéis em `.agents/skills/<papel>/SKILL.md`; ao atuar num papel, leia o SKILL.md dele.
2. **Fonte oficial de regras:** `docs/regras-de-negocio.md`. Em divergência entre documentos, valem as regras de negócio. Não invente regras.
3. **Arquitetura e stack:** `docs/architecture/adrs/` (ADR-001). Mudança de contrato OpenAPI ou de porta só com novo ADR aprovado pelo `tech-lead`.
4. **Backlog e lotes:** `docs/backlog/backlog.md` diz qual lote implementa cada função (F01–F18, sem F16) e quais papéis atuam (dev, QA, revisor, segurança).
5. **Rastreabilidade:** atualize `docs/requirements-matrix/traceability_graph.md` e a história `docs/backlog/user-stories/US-Fxx.md` da função.
6. **Quadro de coordenação:** `docs/coordenacao.md` diz quem faz o quê entre Kenzo, ChatGPT e Claude. Leia antes de começar e atualize no início e no fim de cada tarefa. Papéis e regras da parceria em `AGENTS.md`.

## Fluxo de cada lote

História com BDD em 4 dimensões → DoR (`tech-lead` + `appsec-security`) → testes falhando (`qa-sdet`) → implementação (dev do lote) → revisão (`code-reviewer`) → auditoria de DoD (`quality-auditor`) → commit e push na `main`.

## Skills de processo (plugin `agent-skills`)

Os papéis da squad (`.agents/skills/`) dizem **quem** atua e **quais regras do projeto** valem. As skills do plugin `agent-skills` dizem **como** executar cada etapa, com verificação. Use as duas juntas. Em conflito, valem este arquivo, `.agents/rules/` e `docs/regras-de-negocio.md`.

O agente principal orquestra o lote sozinho: ao receber "implementa o Fxx" (ou um bug, uma revisão), ele segue o fluxo abaixo, carrega as skills de cada etapa e dispara os subagentes, sem que o Kenzo precise chamar cada um. Ele pausa só para o Kenzo aprovar o plano do lote, decidir algo fora das regras de negócio ou autorizar deploy.

| Etapa do lote | Papel da squad | Skills / agentes do `agent-skills` |
|---|---|---|
| História BDD | `product-owner`, `requirements-engineering`, `technical-writing` | `interview-me` (se o requisito estiver vago), `spec-driven-development` |
| DoR | `tech-lead`, `appsec-security` | `api-and-interface-design` (contrato OpenAPI), `documentation-and-adrs`, `security-and-hardening`, `planning-and-task-breakdown` |
| Testes falhando | `qa-sdet` | `test-driven-development` (pytest no backend; vitest e Playwright no frontend) |
| Implementação | dev do lote | `incremental-implementation`, `source-driven-development` (FastAPI, SQLAlchemy, React); no frontend, `frontend-ui-engineering` |
| Bug ou teste quebrado | dev do lote + `qa-sdet` | `debugging-and-error-recovery` (todo bug ganha teste que o reproduz) |
| Revisão | `code-reviewer` | subagente `agent-skills:code-reviewer` com o checklist de POO/SOLID/hexagonal do papel; `code-simplification` se houver complexidade |
| Auditoria de DoD | `quality-auditor` | subagentes `code-reviewer`, `security-auditor` e `test-engineer` em paralelo (padrão do `/agent-skills:ship`); o `quality-auditor` confere a rastreabilidade e emite o laudo |
| Telas do site | `product-design` | `accessibility-auditor` (`/agent-skills:a11y`), `web-performance-auditor` (`/agent-skills:webperf`) quando a mudança toca UI |
| Commit e push | dev do lote | `git-workflow-and-versioning` (commits atômicos direto na `main`) |
| CI, deploy, monitoramento | `devops-sre` | `ci-cd-and-automation`, `observability-and-instrumentation`, `shipping-and-launch` |

Regras do uso das skills:
- Os nomes `/ship` e `/review` colidem com comandos nativos: use `/agent-skills:ship` e `/agent-skills:review`.
- O `/agent-skills:ship` só produz go/no-go. Deploy em produção continua dependendo do ok explícito do Kenzo.
- Subagentes não chamam subagentes: quem dispara e junta os relatórios é o agente principal.
- Os exemplos das skills são em TypeScript ou genéricos. Aplique-os com a stack e a arquitetura hexagonal do projeto (ADR-001).

## Branches e publicação

- Trabalhe direto na `main` e faça push nela (decisão do Kenzo, 15/12/2026). Não crie branches nem PRs, a menos que o Kenzo peça. Esta regra prevalece sobre a de `feature/*` em `.agents/rules/agent_orchestration.md`.
- Nunca deploy em produção sem o ok explícito do Kenzo.
- Commits semânticos (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`).
- Segredos (senhas, chaves, e-mail de alertas) ficam em variáveis de ambiente, nunca no repositório.

## Graphify (mapa do projeto)

Decisão do Kenzo, 19/12/2026. O grafo fica em `graphify-out/`, só na máquina local (fora do Git).

- **Consultar primeiro.** Antes de procurar ou ler qualquer coisa do projeto, consulte o grafo. Depois leia só os arquivos que ele apontar.
  - Pergunta ampla: `graphify query "<pergunta>"`.
  - Busca exata: `graphify def NOME`, `graphify callers NOME`, `graphify importers ARQUIVO`, `graphify tests NOME`, `graphify outline ARQUIVO`.
  - O grafo aponta onde olhar; o arquivo é a verdade. Use `grep` para textos literais, configuração e o que o grafo não cobre (ex.: `Caddyfile`).
- **Atualizar sempre.** Depois de qualquer mudança em código ou arquivos, antes de encerrar a tarefa:
  - código: `graphify update .` (sem custo de LLM);
  - documentos e imagens: `/graphify . --update`, só com os arquivos alterados.
- Se `graphify-out/graph.json` não existir, avise o Kenzo e siga com a busca normal.
