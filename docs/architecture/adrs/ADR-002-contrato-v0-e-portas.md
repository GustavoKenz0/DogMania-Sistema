---
id: ADR-002
title: Contrato OpenAPI v0, portas congeladas e limites técnicos do Lote 0
type: adr
status: proposto
date: 2026-12-15
roles: [tech-lead, appsec-security, senior-development, qa-sdet]
---

# ADR-002 — Contrato OpenAPI v0, portas congeladas e limites técnicos

**Status:** Proposto (aprovação junto com o PR do Lote 0)
**Papéis:** `tech-lead` (decisão), `appsec-security` (autorização e CSRF), `senior-development` (portas), `qa-sdet` (testes de contrato)

## 1. Contexto

A [ADR-001](ADR-001-stack-e-arquitetura.md) pede que o Lote 0 congele contratos para os Lotes 1A–1D rodarem em paralelo. Este registro fixa o que foi congelado e as decisões técnicas que as regras de negócio não cobrem.

## 2. Decisões

### 2.1 Contrato OpenAPI v0

- Arquivo oficial: [`docs/api/openapi-v0.json`](../../api/openapi-v0.json), gerado do código por `python -m dogmania.adapters.inbound.http.exportar_openapi`.
- O teste `backend/tests/contract/test_contrato_openapi.py` falha se a API divergir do arquivo; o CI falha se os tipos do frontend (`frontend/src/api/esquema.d.ts`) divergirem do arquivo.
- Todas as 29 rotas do backlog existem desde o Lote 0. As que pertencem a outro lote respondem `501 nao_implementado` com o lote no texto; o lote dono troca a implementação **sem mudar o esquema**.
- Mudança de esquema (campo, rota, código de resposta) só por PR com este ADR atualizado ou um novo, aprovado pelo `tech-lead`.

Convenções do contrato:

| Tema | Decisão |
| --- | --- |
| Preço | Texto decimal com ponto (`"199.90"`), nunca número de ponto flutuante (RN-08: sem arredondar) |
| Erros | Sempre o esquema `Erro {codigo, mensagem, campos[]}`; 422 traz o campo de cada problema |
| Identificadores | UUID. As 8 categorias e 73 subcategorias iniciais têm UUID fixo (uuid5), iguais no banco, nos testes e nos mocks |
| Paginação | `pagina` a partir de 1; `tamanho` padrão 12 no catálogo público (RN-48) e 24 nas listas do admin, máximo 60 |
| Sessão admin | Cookie `dogmania_sessao` (HttpOnly). Escritas exigem `X-CSRF-Token`, devolvido por `GET /api/admin/sessao` |
| Idempotência | `POST /api/admin/produtos` exige o cabeçalho `Idempotency-Key` (UUID) |
| Imagem | `{"tipo": "url", "url"}` ou `{"tipo": "arquivo", "chave"}` (chave devolvida por `POST /api/admin/imagens`) |

### 2.2 Portas de saída

As portas da ADR-001 (seção 2.2) foram declaradas. Para cada lote depender só do que usa (ISP), duas foram separadas da escrita:

| Porta | Adaptador real | Observação |
| --- | --- | --- |
| `RelogioPort`, `UnitOfWorkPort` | Lote 0 | `with uow: ...; uow.commit()`; sem commit, desfaz |
| `CategoriaRepositoryPort` | Lote 0 (SQL completo) | Agregado categoria + subcategorias |
| `ProdutoRepositoryPort` | Lote 0 (CRUD e contagens) | Inclui busca por chave de idempotência |
| `AuditoriaPort` | Lote 0 (`registrar`) | Escrita na mesma transação |
| `CatalogoPublicoPort` | Lote 1B | Só itens À venda; relacionados e destaques |
| `SessaoAdminPort` | Lote 1A | `criar`, `validar`, `csrf_confere`, `encerrar` |
| `ConsultaProdutosAdminPort` | Lote 2A | **Nova (separada)**: lista com contagens |
| `ArmazenamentoImagemPort` | Lote 2B | |
| `ConsultaAuditoriaPort` | Lote 2C | **Nova (separada)**: consulta e expurgo |
| `NotificadorEmailPort` | Lote 1A / 3 | |

Todas têm adaptador em memória em `backend/src/dogmania/adapters/outbound/memoria/`, com o mesmo comportamento esperado do real (ex.: catálogo em memória nunca devolve Sem estoque).

### 2.3 Banco

- Uma migração inicial (`0001`) cria **todas** as tabelas que os Lotes 1 e 2 usam (`categorias`, `subcategorias`, `produtos`, `contas_admin`, `sessoes_admin`, `registros_auditoria`), as extensões `unaccent` e `pg_trgm`, a função `dogmania_normalizar` e o índice de busca. Assim os lotes paralelos não criam migrações concorrentes.
- Regras também garantidas pelo banco: nome de categoria único sem caixa e diferente de "Todos", preço entre 0,01 e 500.000,00, descrição até 5.000, uma única forma de imagem, categoria com produtos não pode ser apagada (`RESTRICT`).
- Só o hash SHA-256 do token de sessão fica no banco.
- Lote que precisar mudar o esquema cria a migração seguinte (`0002_...`) e avisa os outros threads; o teste `test_esquema_sem_divergencia.py` garante que migração e `tabelas.py` batem.

### 2.4 `require_admin` antes do Lote 1A

- Toda rota `/api/admin/*` (exceto entrar e recuperar senha) passa por `require_admin`; o teste percorre o contrato e confirma 401 sem sessão em cada uma.
- Até o Lote 1A, o adaptador de sessão é o em memória: **nega tudo por padrão**. Fora de produção, `DOGMANIA_TOKEN_ADMIN_DESENVOLVIMENTO` (16+ caracteres) vale como sessão e como token CSRF, para os Lotes 1C e 1D testarem o painel. Em produção esse valor é ignorado.

### 2.5 Limites técnicos não definidos nas regras

| Item | Limite | Base |
| --- | --- | --- |
| Nome de categoria | 2 a 80 caracteres | Mesmo limite da subcategoria nos requisitos funcionais |
| Termo de busca | até 100 caracteres | Proteção contra abuso (DoS) |
| E-mail | até 254 caracteres | RFC 5321 |
| Corpo da requisição no Caddy | até 6 MB | Upload de 5 MB (RN-14) com folga |

### 2.6 Associações da RN-12 na semente

A seção 8 das regras lista as subcategorias, mas não diz explicitamente a qual subcategoria de animal cada seção geral se liga. A semente liga 18 delas pelo nome (ex.: Rações › "Ração para cães" → Cães › "Ração"; Higiene › "Areias e Banheiros" → Gatos › "Areias e Banheiros"). As outras 4 de Higiene ("Shampoos e Condicionadores", "Escovas e Pentes", "Higiene Bucal", "Limpeza de Ambientes") ficam sem associação. A loja pode mudar isso pelo painel (Lote 1C).

## 3. Consequências

- Lotes 1A–1D começam juntos, cada um trocando seus `501` pela implementação e mantendo os testes de contrato verdes.
- Conflitos esperados ficam pequenos e localizados: `bootstrap.py` (cada lote acrescenta seus casos de uso) e `App.tsx` (cada lote troca seu marcador de página).
- Qualquer divergência de contrato aparece no CI antes da revisão.
