---
id: US-Fxx
title: "Título curto da função"
epic: "[[backlog]]"
type: user-story
status: ready | in_progress | implemented
priority: high | medium | low
lote: "1A"
regras: ["RN-xx"]
requisitos: ["RF-xxx"]
tags: []
ports: ["[[NomeDaPorta]]"]
classes: ["[[ClasseDeDominio]]"]
tables: ["[[tabela]]"]
tests: ["[[test_arquivo.py]]"]
---

# US-Fxx — Título

**Como** <quem>, **quero** <o quê>, **para** <por quê>.

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: ...
  Dado ...
  Quando ...
  Então ...
```

### Alternativo
### Exceção
### Caos (falhas de infraestrutura, concorrência, repetição)

## Definition of Ready
- [ ] Regras citadas existem em `docs/regras-de-negocio.md` (nada inventado)
- [ ] Rotas e esquemas já estão no contrato `docs/api/openapi-v0.json` (ou ADR para mudar)
- [ ] Portas usadas existem; `appsec-security` revisou autorização e entradas

## Definition of Done
- [ ] Testes escritos antes (vermelho) e agora verdes; sem regressão
- [ ] `code-reviewer` sem apontamentos bloqueantes
- [ ] Rastreabilidade atualizada; checklist da função marcado em `plano-funcionalidades.md`
- [ ] Laudo do `quality-auditor`
