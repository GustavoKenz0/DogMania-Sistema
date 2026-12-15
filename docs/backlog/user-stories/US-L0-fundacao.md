---
id: US-L0
title: "Fundação: esqueleto, domínio, contrato e pipeline"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "0"
regras: ["RN-05", "RN-06", "RN-07", "RN-08", "RN-09", "RN-10", "RN-11", "RN-12", "RN-13", "RN-14", "RN-18", "RN-35", "RN-38", "RN-39"]
requisitos: ["RF-CLI-09", "RF-OPS-04"]
tags: [fundacao, arquitetura]
ports: ["[[CategoriaRepositoryPort]]", "[[ProdutoRepositoryPort]]", "[[AuditoriaPort]]", "[[UnitOfWorkPort]]", "[[CatalogoPublicoPort]]", "[[SessaoAdminPort]]", "[[ConsultaProdutosAdminPort]]", "[[ConsultaAuditoriaPort]]", "[[ArmazenamentoImagemPort]]", "[[NotificadorEmailPort]]", "[[RelogioPort]]"]
classes: ["[[Produto]]", "[[Categoria]]", "[[Subcategoria]]", "[[Preco]]", "[[Descricao]]", "[[Selo]]", "[[NomeCategoria]]", "[[ImagemProduto]]", "[[RegistroAuditoria]]"]
tables: ["[[categorias]]", "[[subcategorias]]", "[[produtos]]", "[[contas_admin]]", "[[sessoes_admin]]", "[[registros_auditoria]]"]
tests: ["[[test_valores.py]]", "[[test_entidades.py]]", "[[test_taxonomia.py]]", "[[test_adaptadores_memoria.py]]", "[[test_repositorios_sql.py]]", "[[test_migracao_e_semente.py]]", "[[test_api_fundacao.py]]", "[[test_contrato_openapi.py]]", "[[fundacao.spec.ts]]"]
---

# US-L0 — Fundação do sistema

**Como** squad que vai construir F01–F18 em lotes paralelos, **quero** um esqueleto rodando com domínio, portas, banco, contrato de API e pipeline de qualidade, **para** que os Lotes 1A–1D trabalhem ao mesmo tempo sem se bloquear e sem divergir das regras.

## Critérios de aceite

### Caminho feliz
```gherkin
Cenário: Pilha local sobe com um comando
  Dado um .env com POSTGRES_PASSWORD
  Quando rodo "docker compose up --build"
  Então o banco recebe a migração 0001 com as 8 categorias e 73 subcategorias da seção 8
  E GET /health/ready responde 200 "pronto"
  E o site abre em http://localhost:8080 com cabeçalhos de segurança

Cenário: Dados da loja vêm de um único lugar (RN-35)
  Quando chamo GET /api/loja
  Então recebo endereço, CEP, telefones, WhatsApp 554499865542, Instagram e o horário de sábado 08:30–13:00

Cenário: Regras de cadastro valem no domínio e no banco
  Dado um preço de "500000.00", uma descrição de 5.000 caracteres e um selo de 30
  Então o produto é aceito
  E com "500000.01", 5.001 caracteres ou 31 caracteres ele é recusado com o campo do problema
```

### Alternativo
```gherkin
Cenário: Rota de outro lote
  Quando chamo GET /api/produtos antes do Lote 1B
  Então recebo 501 "nao_implementado" com o lote responsável, no esquema Erro do contrato

Cenário: Desenvolvimento do painel antes do login real
  Dado DOGMANIA_TOKEN_ADMIN_DESENVOLVIMENTO configurado fora de produção
  Quando envio o cookie dogmania_sessao com esse valor
  Então as rotas /api/admin são alcançadas
```

### Exceção
```gherkin
Cenário: Rota administrativa sem sessão (RN-39)
  Quando chamo qualquer rota /api/admin/* sem sessão válida
  Então recebo 401 "nao_autenticado"

Cenário: Escrita sem token CSRF
  Dado uma sessão válida
  Quando faço POST sem o cabeçalho X-CSRF-Token correto
  Então recebo 403 "csrf_invalido"

Cenário: Categoria "Todos" ou repetida (RN-09, RN-10)
  Quando tento gravar "todos" ou "CÃES" como nova categoria
  Então o domínio e o banco recusam
```

### Caos
```gherkin
Cenário: Banco fora do ar
  Dado o PostgreSQL parado
  Então /health/live continua 200 e /health/ready responde 503 "indisponivel", sem detalhes internos

Cenário: Falha no meio de uma transação
  Dado um produto e um registro de auditoria na mesma UnitOfWork
  Quando a gravação da auditoria falha
  Então o produto também não é gravado (RNF-20)

Cenário: Erro inesperado na API
  Então a resposta é 500 "erro_interno" sem stack nem texto interno, e o log guarda o request_id

Cenário: Serviço indisponível na tela (F17)
  Quando a API responde 502/503/504 ou a rede falha
  Então a tela mostra "fora do ar" com nova tentativa, diferente de lista vazia e de erro comum
```

## Evidência TDD

- Vermelho: `test: testes do domínio da fundação (fase vermelha)` (commit 398ecd5) — 4 arquivos sem implementação; também os testes de API, SQL e frontend foram escritos e rodados falhando antes do código.
- Verde: 141 testes de backend (com PostgreSQL 16), 25 Vitest e 10 cenários Playwright em celular, tablet e computador, sem violações axe WCAG A/AA.

## Definition of Ready
- [x] Regras citadas existem nas regras de negócio v2
- [x] Contrato e portas descritos na [ADR-002](../../architecture/adrs/ADR-002-contrato-v0-e-portas.md)
- [x] `appsec-security`: autorização por padrão negada, CSRF, cabeçalhos, segredos fora do repositório

## Definition of Done
- [x] Testes verdes, sem regressão
- [x] Revisão do `code-reviewer` e do `appsec-security` registrada no PR
- [x] Rastreabilidade atualizada
- [ ] Aprovação do Kenzo no PR
