---
id: US-F14
title: "Histórico de alterações (auditoria)"
epic: "[[backlog]]"
type: user-story
status: in_progress
priority: high
lote: "2C"
regras: ["RN-38", "RN-39", "RN-44", "RN-45"]
requisitos: ["RF-OPS-03", "RF-ADM-NOV-02", "RNF-27"]
tags: [auditoria, historico, painel]
ports: ["[[AuditoriaPort]]", "[[ConsultaAuditoriaPort]]", "[[RelogioPort]]"]
classes: ["[[RegistroAuditoria]]", "frontend: TelaHistorico, historicoApi"]
tables: ["[[registros_auditoria]]"]
tests: ["[[historicoApi.test.ts]]", "[[TelaHistorico.test.tsx]]", "[[historico-alertas.spec.ts]]", "[[test_repositorios_sql.py]]"]
---

# US-F14 — Histórico de alterações (auditoria)

**Como** administrador da Dogmania (ADMIN ou SUPER_ADMIN), **quero** consultar no painel as alterações de produtos e categorias dos últimos 14 dias, com quem fez, quando, o que mudou e os valores antes e depois, **para** entender e conferir mudanças, inclusive a que foi substituída numa edição simultânea (RN-38, RN-45).

**Situação (21/12/2026): frontend e backend prontos.** A tela `/dogmania-painel/historico` foi feita contra o contrato congelado `GET /api/admin/auditoria` (`PaginaAuditoria`). Na T-07 o backend passou a responder a rota (filtros, paginação, janela de 14 dias), o `worker` do Docker Compose expurga a cada hora e o banco recusa alterar ou apagar registros válidos (migração 0004). Decisões no [ADR-009](../../architecture/adrs/ADR-009-historico-e-expurgo.md). Os cenários antes marcados "fase seguinte" estão em **Relatório do backend**, no fim.

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Consultar o histórico dos últimos 14 dias (RN-38, RF-ADM-NOV-02)
  Dado uma sessão administrativa válida
  Quando abro /dogmania-painel/historico
  Então vejo cada registro com a ação, o tipo e o nome do item
  E a data e hora no fuso de Brasília, no formato pt-BR (ex.: 16/12/2026, 14:30)
  E a conta responsável (ADMIN ou SUPER_ADMIN)
  E só os campos que mudaram, cada um com o valor antes e o valor depois, em texto legível
  E nenhum botão para editar ou apagar registros

Cenário: Filtrar por período, ação e tipo de item (RN-38)
  Quando escolho "de 10/12/2026 até 12/12/2026", a ação "Edição" e o item "Categoria" e clico em "Filtrar"
  Então a tela pede GET /api/admin/auditoria com inicio=2026-12-10T00:00:00-03:00,
    fim=2026-12-12T23:59:59.999-03:00, acao=edicao, tipo_item=categoria e pagina=1
  E os filtros ficam no endereço da página (recarregar mantém o resultado)

Cenário: Ver o histórico de um item (filtro por produto ou categoria)
  Quando clico em "Ver histórico deste item" num registro de "Cães"
  Então a tela pede o histórico com item_id do item
  E informa "Mostrando só o histórico de: Cães", com a opção "Ver todos os itens"

Cenário: Paginação
  Dado 30 registros e o tamanho padrão de 24 por página
  Quando clico em "Próxima"
  Então vejo "Página 2 de 2", os filtros continuam valendo e o foco vai para o resultado
```

### Alternativo
```gherkin
Cenário: Nenhuma alteração no período
  Quando o servidor devolve itens = []
  Então vejo "Nenhuma alteração encontrada", que é diferente da falha

Cenário: Cadastro e exclusão
  Dado um registro "criacao" (antes = null) ou "exclusao" (depois = null)
  Então cada campo aparece com "(sem valor)" do lado que não existe

Cenário: Valor composto vindo da auditoria (ex.: ligação de subcategoria)
  Dado depois = {"ligada_a": {"id": "...", "nome": "Rações › Ração para cães"}}
  Então vejo "Também aparece em: (sem valor) → Rações › Ração para cães", sem JSON cru

Cenário: Filtro inválido no endereço
  Dado o endereço ?acao=apagar&pagina=-3&item=xyz&de=2020-01-01
  Então a tela ignora esses valores e consulta sem eles, sem erro para o administrador
```

### Exceção
```gherkin
Cenário: Virada do dia em Brasília (revisão, bloqueante corrigido)
  Dado a tela aberta às 23:55 de 16/12
  Quando às 00:05 de 17/12 filtro "de 17/12 até 17/12"
  Então a consulta sai com inicio=2026-12-17T00:00:00-03:00 (a janela é recalculada a cada leitura do endereço)
  E um início que saiu da janela dá erro no campo, sem consultar
  E um período do endereço que deixou de valer é avisado ("O período do endereço foi ignorado…"), nunca descartado calado

Cenário: Datas do endereço valem cada uma por si
  Dado ?de=2026-12-10&ate=amanha
  Então "de" continua valendo e só "ate" é ignorado (com aviso)
  E uma data inexistente (2027-02-30) é ignorada

Cenário: Página além do total
  Dado ?acao=edicao&pagina=5 e o servidor devolve itens = []
  Então vejo o vazio "com esses filtros" e o botão "Ir para a página 1", que mantém a ação

Cenário: Período invertido ou fora dos 14 dias
  Quando informo "de" depois de "até", ou uma data anterior aos últimos 14 dias
  Então vejo a mensagem no campo e nenhuma consulta é feita

Cenário: Sessão vencida (RN-44)
  Quando a consulta devolve 401
  Então o painel some e volta o login com "Sua sessão expirou. Entre de novo."

Cenário: Conteúdo do servidor com marcação
  Dado item_nome = "<img src=x onerror=alert(1)>"
  Então o texto aparece literalmente, sem virar HTML

Cenário: Registros não podem ser alterados (RN-38)
  Então a API não tem rota de escrita para auditoria (405)
  E o banco recusa UPDATE, TRUNCATE e DELETE de registro com menos de 14 dias
```

### Caos (falhas de infraestrutura, concorrência, repetição)
```gherkin
Cenário: Serviço fora do ar ou resposta inválida
  Quando a consulta devolve 503, cai a rede ou chega HTML no lugar de JSON
  Então vejo "indisponível" (503/rede) ou a falha genérica, com "Tentar novamente", nunca lista vazia

Cenário: Resposta 200 malformada
  Quando o corpo não tem a forma de PaginaAuditoria
  Então vejo a falha com "Tentar novamente", nunca "carregando" para sempre

Cenário: Campos com nomes do protótipo
  Dado antes/depois com "__proto__", "constructor" ou "toString", ou ação desconhecida
  Então aparecem como texto, sem rótulo herdado do protótipo

Cenário: Troca rápida de filtros
  Quando mudo de página duas vezes seguidas
  Então só a resposta da última consulta é mostrada (as anteriores são canceladas)

Cenário: Registro na mesma transação da mutação
  Quando a gravação de um produto ou categoria falha
  Então nenhum registro de auditoria é criado (sem sucesso falso)

Cenário: Expurgo após 14 dias
  Dado um RelogioPort controlado 14 dias à frente
  Quando o worker roda o expurgo
  Então os registros mais antigos somem e os recentes continuam
```

## Definition of Ready
- [x] Regras citadas existem em `docs/regras-de-negocio.md` (RN-38, RN-39, RN-44, RN-45) — nada inventado
- [x] Rota e esquemas no contrato `docs/api/openapi-v0.json`: `GET /api/admin/auditoria` (filtros `inicio`, `fim`, `acao`, `tipo_item`, `item_id`, `pagina`, `tamanho`) e `PaginaAuditoria`/`RegistroAuditoria`; sem mudança de contrato
- [x] `appsec-security` (frontend): rota só dentro da área autenticada; 401 → `perdeuAcesso()`; conteúdo do servidor sempre como texto (sem `dangerouslySetInnerHTML`); a tela não exibe credenciais — o registro não deve contê-las (garantia do backend)
- [x] `tech-lead`: tela contra o contrato congelado, backend em fase seguinte (decisão do Kenzo)

Limites do contrato registrados (não inventados na tela):
- "Quem" é só o papel (`conta_papel`: ADMIN/SUPER_ADMIN), como pede a RN-38; o contrato não traz e-mail nem nome da conta.
- O deslocamento de Brasília é fixo em `-03:00`. Um teste confere, via `Intl`, que `America/Sao_Paulo` está em GMT-03:00 em todos os meses deste ano e do próximo: se o horário de verão voltar, o teste falha.
- "Indisponível" no painel usa texto próprio ("O servidor da loja não respondeu agora."), sem o WhatsApp do site público.
- Depois de "Tentar novamente" o foco vai para o `h1`; ao filtrar ou paginar, para o título "Resultado"; a tabela rolável tem nome e recebe foco.
- O filtro "produto ou categoria" é por **tipo de item** (`tipo_item`) e por **item específico** (`item_id`, escolhido a partir de um registro). Não há busca por nome do item no contrato.

## Definition of Done
- [x] Testes do frontend escritos antes (vermelho) e agora verdes
- [x] Testes do backend (consulta, autorização, mesma transação, expurgo, worker) — T-07
- [x] `code-reviewer` sem apontamentos bloqueantes (T-07: o único importante, worker sem `DOGMANIA_URL_SITE` em produção, foi corrigido)
- [x] Rastreabilidade atualizada (linha F14)
- [ ] Laudo do `quality-auditor` e checklist do `plano-funcionalidades.md` (após o backend)

## Relatório do backend (T-07, 21/12/2026)

- **Consulta:** `ConsultarHistorico` com `ConsultaAuditoriaSql`. Mais recentes primeiro, `id` desempata. Janela de 14 dias aplicada na consulta, mesmo antes do expurgo. `inicio` e `fim` incluídos; data sem fuso ou período invertido → 422 em português. 24 por página, até 60. Banco fora → 503.
- **Expurgo:** `ExpurgarAuditoria` com o `RelogioPort` (`agora − 14 dias`), também limitado ao relógio do banco. Lotes de 5.000 com limite de tempo. Repetir não apaga registros válidos.
- **Worker:** serviço `worker` no Docker Compose (`python -m dogmania.worker`). Expurga ao subir e a cada hora; com o banco fora, registra no log e tenta de novo em 5 minutos; SIGTERM encerra na hora. Healthcheck pelo arquivo de batimento (último expurgo bom há menos de 75 minutos). Testado numa pilha descartável: subiu saudável, expurgou só os vencidos, sobreviveu ao banco desligado e parou em 1 s.
- **Imutabilidade:** migração 0004 (trigger). Limite: não protege contra quem tem a senha do banco; papéis separados no Lote 3 (backlog).
- **Testes:** `test_casos_de_uso_auditoria.py`, `test_api_auditoria.py`, `test_auditoria_sql.py` (PostgreSQL real).
- **Auditoria de DoD:** `code-reviewer`, `security-auditor` e `test-engineer`. Corrigidos: worker sem `DOGMANIA_URL_SITE` em produção, expurgo travando com relógio adiantado, lote sem limite de tempo, healthcheck sensível a uma falha só, deslocamento além do total, testes de borda no SQL. Ficaram no backlog do Lote 3: papéis do banco e data do `INSERT`.
