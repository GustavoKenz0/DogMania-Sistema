# DogMania — Sistema

Catálogo online da Dogmania Pet Shop (Maringá/PR). O site mostra os produtos e leva o cliente ao WhatsApp da loja, onde a compra é combinada. Não há checkout. A equipe mantém o catálogo por uma área administrativa.

## Documentação

| Documento | Conteúdo |
| --- | --- |
| [docs/app.md](docs/app.md) | Visão geral do site, para quem é e o que não faz |
| [docs/regras-de-negocio.md](docs/regras-de-negocio.md) | Regras da loja, com as decisões de 14/12/2026 (versão 2) |
| [docs/requisitos-funcionais.md](docs/requisitos-funcionais.md) | O que clientes e administradores conseguem fazer |
| [docs/requisitos-nao-funcionais.md](docs/requisitos-nao-funcionais.md) | Velocidade, segurança, acessibilidade, disponibilidade e recuperação |
| [docs/plano-funcionalidades.md](docs/plano-funcionalidades.md) | Plano de reconstrução (F01–F18, sem a F16) com checklist e testes exigidos |
| [docs/architecture/adrs/ADR-001-stack-e-arquitetura.md](docs/architecture/adrs/ADR-001-stack-e-arquitetura.md) | Stack, arquitetura hexagonal e implantação na VPS (aprovada) |
| [docs/backlog/backlog.md](docs/backlog/backlog.md) | Funções em lotes paralelos, com os papéis da squad em cada um |
| [docs/requirements-matrix/traceability_graph.md](docs/requirements-matrix/traceability_graph.md) | Rastreabilidade entre regras, funções e testes |

Quando houver divergência entre documentos, valem as [regras de negócio](docs/regras-de-negocio.md).

## Squad de agentes

A pasta [.agents](.agents/README.md) traz os papéis (tech-lead, product-owner, devs, QA, segurança, revisor, auditor etc.) e as [regras de orquestração](.agents/rules/agent_orchestration.md) usadas na construção. Resumo para agentes em [CLAUDE.md](CLAUDE.md).
