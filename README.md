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
| [docs/architecture/adrs/ADR-002-contrato-v0-e-portas.md](docs/architecture/adrs/ADR-002-contrato-v0-e-portas.md) | Contrato OpenAPI v0, portas congeladas e limites técnicos |
| [docs/architecture/c4.md](docs/architecture/c4.md) | Diagramas C4 e dicionário de dados |
| [docs/requirements-matrix/traceability_graph.md](docs/requirements-matrix/traceability_graph.md) | Rastreabilidade entre regras, funções e testes |

Quando houver divergência entre documentos, valem as [regras de negócio](docs/regras-de-negocio.md).

## Como rodar

### Tudo junto (Docker)

```bash
cp .env.example .env          # preencha POSTGRES_PASSWORD
docker compose up --build     # site em http://localhost:8080
```

O serviço `migrar` aplica as migrações e a semente das categorias antes da API subir.
`/health/live` diz se a API responde; `/health/ready` diz se o catálogo está pronto.

Contas do painel (não há cadastro público; a senha é pedida sem eco — [ADR-003](docs/architecture/adrs/ADR-003-acesso-administrativo.md)):

```bash
docker compose run --rm api python -m dogmania.contas criar loja@exemplo.com --papel ADMIN
docker compose run --rm api python -m dogmania.contas criar dono@exemplo.com --papel SUPER_ADMIN
docker compose run --rm api python -m dogmania.contas desativar|ativar|senha EMAIL
```

O painel fica em `/dogmania-painel`.

### Backend (Python 3.13)

```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -e '.[dev]'
uvicorn dogmania.main:app --reload            # sem DOGMANIA_DATABASE_URL usa dados em memória
pytest                                        # unitários e de contrato
DOGMANIA_TEST_DATABASE_URL=postgresql+psycopg://usuario:senha@localhost:5432/dogmania_test pytest
ruff check src tests && ruff format --check src tests && mypy
```

Documentação interativa da API (fora de produção): http://localhost:8000/api/docs

### Frontend (Node 22)

```bash
cd frontend
npm ci
npm run dev                  # http://localhost:5173, com /api encaminhado para a porta 8000
npm test && npm run lint && npm run typecheck
npm run e2e                  # Playwright: celular, tablet e computador
npm run gerar:tipos          # depois de mudar o contrato (docs/api/openapi-v0.json)
```

## Estrutura

```
backend/src/dogmania/
  domain/               entidades e Value Objects, sem framework
  application/ports/    portas de entrada (casos de uso) e de saída
  application/use_cases/
  adapters/inbound/http/   FastAPI: rotas, DTOs, require_admin, erros, cabeçalhos
  adapters/outbound/       SQLAlchemy (+ migrações Alembic) e dublês em memória
  config/               configuração por ambiente e dados oficiais da loja (RN-35)
  bootstrap.py          composição das dependências
frontend/src/           React: api/ (cliente e tipos do contrato), hooks/, componentes/, paginas/, estilos/
deploy/caddy/           Caddyfile e imagem do site
docs/api/openapi-v0.json   contrato congelado da API (ADR-002)
```

## Para os lotes paralelos (1A–1D)

Leia a [ADR-002](docs/architecture/adrs/ADR-002-contrato-v0-e-portas.md). Em resumo:

- Troque o `501 nao_implementado` das suas rotas pela implementação, sem mudar o esquema; o teste de contrato e o CI acusam qualquer divergência.
- Use as portas de `application/ports/outbound` e os dublês de `adapters/outbound/memoria` nos testes unitários.
- Registre seus casos de uso no `Container` de `bootstrap.py`.
- No frontend, troque o marcador `EmConstrucao` da sua rota em `App.tsx` e use `useRecurso` + `TelaComRecurso` para os estados de tela.
- Login real entregue no Lote 1A (ADR-003). Com banco, crie uma conta pelo `python -m dogmania.contas`. Sem banco (API em memória, fora de produção), `DOGMANIA_TOKEN_ADMIN_DESENVOLVIMENTO` ainda vale como cookie `dogmania_sessao` e como `X-CSRF-Token`.
- Telas do painel ficam dentro de `frontend/src/admin/` e usam `useSessaoAdmin()` para o CSRF; todo `ErroApi` com tipo `nao_autenticado` deve chamar `perdeuAcesso()`.

## Squad de agentes

A pasta [.agents](.agents/README.md) traz os papéis (tech-lead, product-owner, devs, QA, segurança, revisor, auditor etc.) e as [regras de orquestração](.agents/rules/agent_orchestration.md) usadas na construção. Resumo para agentes em [CLAUDE.md](CLAUDE.md).
