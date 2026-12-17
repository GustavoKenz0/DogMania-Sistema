# Verificação do painel (F08–F15) contra o backend real — 17/12/2026

## Ambiente

- Backend real em Docker local (`docker compose up --build -d`), código da `main` em `3525d29`: API FastAPI + PostgreSQL 16 + Caddy em `http://localhost:8080`. Ambiente de teste local, sem dados de produção.
- Nenhuma resposta simulada: as chamadas foram feitas por um script Node contra `:8080` e pelas telas do painel servidas pelo Caddy (`/dogmania-painel`) no navegador.
- Conta descartável `teste-verificacao@exemplo.test` (SUPER_ADMIN), criada com `python -m dogmania.contas criar` e **desativada** ao final (`desativar`). A senha foi gerada aleatoriamente e não ficou registrada.
- Escritas e upload só com dados descartáveis: produto "TESTE-VERIFICACAO…" (preço R$ 1,00, imagem `https://imagens.exemplo.test/teste.webp`) e um PNG 1×1 gerado na hora. Nenhuma escrita foi gravada (todas responderam `501`); `GET /api/produtos` segue com `total: 0`.
- Contratos e endpoints não foram alterados.

## Base que funciona contra o backend real

| Chamada | Resultado |
|---|---|
| `POST /api/admin/sessao` | 200, cookie `dogmania_sessao` + `csrf_token` |
| `GET /api/admin/sessao` | 200 (SUPER_ADMIN) |
| `GET /api/admin/categorias` | 200, 8 categorias (o formulário de produto as lista) |
| `POST /api/admin/produtos` sem `X-CSRF-Token` | 403 `csrf_invalido` (proteção ativa antes do stub) |
| `DELETE /api/admin/sessao` | 204; depois disso `GET /api/admin/produtos` dá 401 `nao_autenticado` |
| `GET /api/produtos?promocao=true&tamanho=4` (público) | 200, lista vazia |

## Matriz por fluxo

Status: **Integrado** = funciona de ponta a ponta com o backend real. **Bloqueado (backend 501)** = a tela chama o endpoint certo, mas ele ainda é stub `nao_implementado`. Nenhum fluxo abaixo pode ser declarado integrado.

| Fluxo | Endpoint(s) chamados pela tela | Resultado observado | Status | Comportamento do frontend | Bloqueio | Responsável sugerido |
|---|---|---|---|---|---|---|
| F08 Listagem (Todos / À venda / Sem estoque / busca) | `GET /api/admin/produtos?disponibilidade=…&pagina=1[&busca=]` | 501 "Disponível a partir do Lote 2A." | Bloqueado (backend 501) | Mostra "Não foi possível carregar. Tente novamente." com botão | Lote 2A | dev backend do Lote 2A |
| Aba "Em promoção" (RN-13a) | `GET /api/admin/produtos?disponibilidade=todos&promocao=true&pagina=1` | 501 (Lote 2A) | Bloqueado (backend 501) | Mesmo erro genérico; URL `?promocao=1` aplicada | Lote 2A (inclui `promocao` e `contagem.promocao`) | dev backend do Lote 2A |
| F09 Cadastro | `POST /api/admin/produtos` (Idempotency-Key + CSRF) | 501 (Lote 2B); sem CSRF, 403 | Bloqueado (backend 501) | "Não foi possível salvar. Tente novamente."; formulário preservado | Lote 2B | dev backend do Lote 2B |
| F10 Edição | `GET` e `PUT /api/admin/produtos/{id}` | 501 (Lote 2B) | Bloqueado (backend 501) | Tela de edição mostra erro genérico com "Tentar novamente" | Lote 2B | dev backend do Lote 2B |
| F11 Chave de estoque | `PUT /api/admin/produtos/{id}/disponibilidade` | 501 (Lote 2A), via API | Bloqueado (backend 501) | Não exercitável pela tela: a chave fica na lista, que não carrega (F08) | Lote 2A | dev backend do Lote 2A |
| F12 Exclusão | `DELETE /api/admin/produtos/{id}` | 501 (Lote 2A), via API | Bloqueado (backend 501) | Não exercitável pela tela (depende da lista) | Lote 2A | dev backend do Lote 2A |
| F13 Upload de imagem | `POST /api/admin/imagens` (multipart, PNG 70 B) | 501 (Lote 2B) | Bloqueado (backend 501) | "O envio de imagens não está disponível agora. Use um endereço HTTPS." (trata 501 de forma específica) | Lote 2B (armazenamento de imagens) | dev backend do Lote 2B |
| F14 Histórico | `GET /api/admin/auditoria?pagina=1` | 501 (Lote 2C) | Bloqueado (backend 501) | Filtros renderizam; resultado mostra erro genérico | Lote 2C | dev backend do Lote 2C |
| F15 Alertas | `GET /api/admin/alertas` | 501 (Lote 3) | Bloqueado (backend 501) | Erro genérico com "Tentar novamente" | Lote 3 (e worker de verificações) | dev backend do Lote 3 + `devops-sre` |

## Falhas do frontend vs. bloqueios do backend

- **Falhas do frontend encontradas:** nenhuma que impeça a integração. Login, sessão, CSRF, saída e carga de categorias funcionam com o backend real, e cada tela chama o método, o caminho e os parâmetros do contrato.
- **Observação de UX (não bloqueante):** com `501`, lista, edição, histórico e alertas mostram o erro genérico "Não foi possível carregar. Tente novamente.". Só o upload distingue o `501`. O botão "Tentar novamente" não resolve um endpoint ainda não implementado. Isso só afeta o período em que os stubs existem. Dono sugerido: `product-design` + dev do frontend. Decidir antes de publicar se vale um estado "recurso ainda não disponível".
- **Bloqueios do backend:** os 9 endpoints da tabela acima (Lotes 2A, 2B, 2C e 3).

## Como repetir

1. `docker compose up --build -d` na raiz.
2. `docker compose run --rm api python -m dogmania.contas criar <email-de-teste> --papel SUPER_ADMIN`.
3. Entre em `http://localhost:8080/dogmania-painel` e percorra lista, abas, novo produto (upload e endereço), edição, histórico e alertas, observando as chamadas `/api/admin/*` na aba de rede.
4. Ao final: `docker compose run --rm api python -m dogmania.contas desativar <email-de-teste>`.

Refazer esta matriz quando cada lote (2A, 2B, 2C, 3) for entregue; só então marcar o fluxo como integrado.
