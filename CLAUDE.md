# DogMania — instruções para agentes

Leia antes de qualquer trabalho neste repositório:

1. **Regras da squad:** `.agents/rules/agent_orchestration.md` (sempre ativas). Papéis em `.agents/skills/<papel>/SKILL.md`; ao atuar num papel, leia o SKILL.md dele.
2. **Fonte oficial de regras:** `docs/regras-de-negocio.md`. Em divergência entre documentos, valem as regras de negócio. Não invente regras.
3. **Arquitetura e stack:** `docs/architecture/adrs/` (ADR-001). Mudança de contrato OpenAPI ou de porta só com novo ADR aprovado pelo `tech-lead`.
4. **Backlog e lotes:** `docs/backlog/backlog.md` diz qual lote implementa cada função (F01–F18, sem F16) e quais papéis atuam (dev, QA, revisor, segurança).
5. **Rastreabilidade:** atualize `docs/requirements-matrix/traceability_graph.md` e a história `docs/backlog/user-stories/US-Fxx.md` da função.

## Fluxo de cada lote

História com BDD em 4 dimensões → DoR (`tech-lead` + `appsec-security`) → testes falhando (`qa-sdet`) → implementação (dev do lote) → revisão (`code-reviewer`) → auditoria de DoD (`quality-auditor`) → commit e push na `main`.

## Branches e publicação

- Trabalhe direto na `main` e faça push nela (decisão do Kenzo, 15/12/2026). Não crie branches nem PRs, a menos que o Kenzo peça. Esta regra prevalece sobre a de `feature/*` em `.agents/rules/agent_orchestration.md`.
- Nunca deploy em produção sem o ok explícito do Kenzo.
- Commits semânticos (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`).
- Segredos (senhas, chaves, e-mail de alertas) ficam em variáveis de ambiente, nunca no repositório.
