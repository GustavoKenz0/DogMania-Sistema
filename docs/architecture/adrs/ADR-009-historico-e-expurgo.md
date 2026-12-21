---
id: ADR-009
title: Consulta do histórico, expurgo de 14 dias e worker
type: adr
status: aprovado
date: 2026-12-21
roles: [tech-lead, appsec-security, senior-development, qa-sdet, devops-sre]
---

# ADR-009 — Consulta do histórico, expurgo de 14 dias e worker

**Status:** Aprovado pelo Kenzo em 21/12/2026, junto com o plano da T-07 (backend do Lote 2C).
**Papéis:** `tech-lead` (portas e worker), `appsec-security` (imutabilidade), `senior-development`, `qa-sdet`, `devops-sre` (Compose)

## 1. Contexto

O contrato v0 (ADR-002) já tinha `GET /api/admin/auditoria` e a porta `ConsultaAuditoriaPort` (consulta e expurgo). Faltavam decisões para implementá-las:

- como garantir os 14 dias da RN-38 se o expurgo atrasar;
- como rodar o expurgo sem depender de uma pessoa;
- como impedir que um erro de programa altere ou apague o histórico.

O contrato OpenAPI **não muda**.

## 2. Decisões

### 2.1 Consulta

- Ordem: mais recentes primeiro; o `id` desempata registros do mesmo instante, para a paginação não repetir nem pular itens.
- Janela de 14 dias aplicada na **consulta** também: um registro com mais de 14 dias nunca aparece, mesmo antes do expurgo.
- `inicio` e `fim` incluídos. Data sem fuso horário ou `fim` anterior a `inicio` → 422 em português.
- Página padrão de 24 itens; máximo de 60 (iguais às outras listas do painel).
- Só leitura (REPEATABLE READ, `statement_timeout` de 5 s). Banco fora do ar → 503, nunca uma lista vazia.
- A resposta não traz a conta que fez a mudança, só o papel (contrato v0).

### 2.2 Expurgo e worker

Decisão do Kenzo: **laço simples em Python**, sem dependência nova.

- O ADR-001 citava APScheduler. Para uma só tarefa por hora, um laço com `threading.Event.wait` basta. O APScheduler pode entrar no Lote 3, se surgirem outras tarefas (alertas, backup).
- Novo serviço `worker` no Docker Compose: mesma imagem da API, `python -m dogmania.worker`.
- O worker expurga ao subir e depois a cada hora. O limite vem do `RelogioPort`: `agora − 14 dias`.
- O expurgo também exige 14 dias pelo relógio do **banco** (o mesmo do trigger). Se o relógio da aplicação adiantar, o expurgo apaga menos, mas não esbarra no trigger nem trava.
- O expurgo apaga em lotes de 5.000, cada lote na sua transação, para não travar a tabela. Cada lote tem `statement_timeout` de 60 s e `lock_timeout` de 5 s.
- Repetir o expurgo é seguro: só apaga o que passou de 14 dias.
- Banco fora do ar: o worker registra o erro no log, continua rodando e tenta de novo em 5 minutos.
- Healthcheck: o worker grava um arquivo de batimento a cada expurgo que dá certo. O contêiner fica saudável se o último deu certo há menos de 75 minutos. Uma falha passageira não muda o estado; falhas seguidas por mais de uma hora deixam o contêiner unhealthy.
- O worker recebe `DOGMANIA_URL_SITE`, porque as configurações de produção exigem `https://` também nele.
- SIGTERM encerra o laço na hora (parada limpa).

### 2.3 Histórico imutável no banco

Decisão do Kenzo: **travar no banco** (migração 0004).

- Trigger em `registros_auditoria`: recusa todo `UPDATE` e `TRUNCATE`.
- `DELETE` só passa para registro com mais de 14 dias pelo relógio do banco. Há 1 hora de folga para diferença entre os relógios do banco e da aplicação.
- Limite: protege contra erro de programa, não contra quem tem a senha do banco.
- Hoje a API, o worker e a migração usam o mesmo usuário, que na imagem oficial do PostgreSQL é **superusuário**. Com essa senha, ou com uma injeção de SQL futura, dá para desligar o trigger. Por isso, no Lote 3 (dívida no backlog): a migração segue com o dono; a API passa a um papel sem superusuário, com só `SELECT` e `INSERT` em `registros_auditoria`; o worker, com só `SELECT` e `DELETE`.
- O trigger não confere `ocorrido_em` no `INSERT`: um erro que grave data antiga faz o registro sumir antes da hora. Fica no backlog do Lote 3, junto com os papéis (os testes de integração hoje gravam datas passadas de propósito).

## 3. Consequências

- O worker é mais um contêiner a monitorar. O healthcheck mostra quando o expurgo para de funcionar.
- Testes de integração gravam registros com datas passadas: o trigger usa o relógio do banco, não o `RelogioFixo` dos testes.
- Para corrigir um registro errado, só com migração revisada (desligar o trigger exige o dono da tabela).
