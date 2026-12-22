---
id: US-F15
title: "Alertas operacionais"
epic: "[[backlog]]"
type: user-story
status: in_progress
priority: high
lote: "3"
regras: ["RN-39", "RN-40", "RN-42", "RN-44"]
requisitos: ["RF-OPS-01", "RF-OPS-NOV-01", "RNF-26", "RNF-27", "RNF-30"]
tags: [alertas, monitoramento, painel, operacao]
ports: ["[[NotificadorEmailPort]]", "[[RelogioPort]]"]
classes: ["frontend: TelaAlertas, alertasApi, useAlertas"]
tables: ["situacoes_monitor", "eventos_alerta", "execucoes_backup"]
tests: ["[[alertasApi.test.ts]]", "[[TelaAlertas.test.tsx]]", "[[historico-alertas.spec.ts]]", "[[test_monitoramento.py]]", "[[test_estado_monitor.py]]", "[[test_sonda_site.py]]", "[[test_worker.py]]", "[[test_api_alertas.py]]", "[[test_monitoramento_sql.py]]"]
---

# US-F15 — Alertas operacionais

**Como** administrador da Dogmania, **quero** ver no painel se o site, o banco de dados e a cópia de segurança estão funcionando, quando foi a última verificação e os eventos recentes de falha e recuperação, **para** saber de um problema e de sua solução mesmo sem abrir o e-mail (RN-40, RF-OPS-01).

**Situação (22/12/2026): frontend e backend prontos; falta configurar os serviços externos.** O worker confere site, banco e backup a cada minuto, grava os eventos e avisa por e-mail ([ADR-010](../../architecture/adrs/ADR-010-alertas-backup-e-hospedagem.md)). O monitor externo, a conta de e-mail e o bucket dependem do Kenzo ([roteiro](../../operacao/publicacao.md)); até lá, o painel mostra "não configurado".

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Funcionamento normal (RF-OPS-01)
  Dado uma sessão administrativa válida e estado = "normal"
  Quando abro /dogmania-painel/alertas
  Então vejo "Funcionando normalmente" com ícone próprio (não só a cor, WCAG 1.4.1)
  E "Última verificação" com data e hora de Brasília em pt-BR

Cenário: Eventos de falha e recuperação (RN-40)
  Dado eventos de falha e de recuperação do site, do banco e da cópia de segurança
  Então vejo os eventos do mais recente para o mais antigo (até 30), cada um com tipo
    ("Falha" ou "Recuperação"), componente, data e hora, descrição
    e se o e-mail ao responsável foi enviado ou não (RF-OPS-NOV-01)

Cenário: Atualização periódica discreta
  Dado a tela aberta
  Quando passa o intervalo de atualização (1 minuto)
  Então a tela consulta de novo sem mostrar "carregando", sem piscar e sem mover o foco
  E só anuncia ao leitor de tela quando o estado muda
  E "Atualizar agora" faz a mesma consulta na hora
```

### Alternativo
```gherkin
Cenário: Cada estado é distinguível (RF-OPS-01, plano F15)
  Esquema do Cenário: estado <estado>
    Então vejo o título <titulo> com ícone e texto próprios
    Exemplos:
      | estado          | titulo                               |
      | normal          | Funcionando normalmente              |
      | falha           | Falha detectada                      |
      | repouso         | Serviço em repouso                   |
      | desconhecido    | Situação desconhecida                |
      | nao_configurado | Monitoramento não configurado        |
      | indisponivel    | Monitoramento indisponível           |

Cenário: Monitoramento não configurado
  Dado estado = "nao_configurado"
  Então a tela explica que falhas não estão sendo detectadas nem avisadas por e-mail
  E orienta pedir a quem cuida da hospedagem a configuração do monitor e do e-mail de destino
  E não mostra nenhum endereço, chave ou senha

Cenário: Sem eventos
  Dado eventos = []
  Então vejo "Nenhuma falha ou recuperação registrada." junto do estado (não é falha)

Cenário: Aba em segundo plano
  Quando a aba fica oculta, a atualização periódica pausa; ao voltar, consulta na hora
```

### Exceção
```gherkin
Cenário: Resposta ambígua nunca vira "normal" (plano F15)
  Dado estado com valor fora do contrato, ou "normal" sem verificado_em
  Então a tela mostra "Situação desconhecida"

Cenário: Verificação velha ou no futuro (decisão do tech-lead, 16/12/2026)
  Dado estado = "normal"
  Quando verificado_em tem mais de 5 minutos (5 ciclos do monitor de 1 minuto) ou está mais de 1 minuto no futuro
  Então a tela mostra "Situação desconhecida"
  E o mesmo vale depois de falhas seguidas de atualização: se os dados na tela passam de 5 minutos, o cartão deixa de dizer "Funcionando normalmente"

Cenário: Eventos fora do contrato
  Quando algum evento vem fora do contrato (tipo, componente, data ou id inválidos)
  Então vejo "N eventos não puderam ser lidos."
  E "normal" vira "desconhecido" (uma "falha" conhecida continua "falha", para não esconder um problema)

Cenário: Falha numa atualização depois de já ter dados
  Quando a consulta periódica falha (503, rede ou 500)
  Então os últimos dados continuam na tela com o aviso
    "Não foi possível atualizar agora. As informações abaixo podem estar desatualizadas."
  E o estado mostrado não muda para "normal" nem para "recuperado"
  E a região fixa de anúncio diz "Não foi possível atualizar agora. As informações podem estar desatualizadas."
  E, quando volta a atualizar, diz "Alertas atualizados de novo."

Cenário: Saída da falha inicial
  Quando a primeira consulta falha e depois "Tentar novamente" ou a consulta periódica dá certo
  Então os dados aparecem, a região de anúncio diz "Alertas atualizados de novo." e o foco vai para o título "Alertas" (pela consulta periódica, só se o foco tinha ficado sem dono)

Cenário: Respostas fora de ordem e saída da tela
  Quando "Atualizar agora" responde antes da consulta periódica atrasada
  Então a resposta atrasada é descartada
  E, depois de sair da tela, nenhuma consulta é feita

Cenário: Sessão vencida (RN-44)
  Quando qualquer consulta devolve 401
  Então o painel some, volta o login e a atualização periódica para

Cenário: Primeira consulta falha
  Então vejo "indisponível" (503/rede) ou a falha genérica com "Tentar novamente"
```

### Caos (falhas de infraestrutura, concorrência, repetição)
```gherkin
Cenário: Monitor de 1 minuto detecta queda
  Quando o site falha em 2 verificações seguidas
  Então um evento "falha" do componente "site" é registrado e um e-mail é enviado

Cenário: Sem e-mails repetidos (RN-40)
  Dado uma falha em aberto
  Quando o monitor detecta a mesma falha de novo
  Então nenhum novo e-mail é enviado; na recuperação sai um novo e-mail

Cenário: Falha no envio do e-mail (RF-OPS-NOV-01)
  Quando o SMTP falha
  Então o evento aparece com email_enviado = false ("E-mail não enviado")

Cenário: Endereço de destino é configuração (RN-40)
  Então o endereço vem de variável de ambiente e nunca aparece na API nem no código

Cenário: Banco fora do ar e worker reiniciado (RN-40)
  Dado um e-mail de falha já enviado e o banco ainda fora
  Quando o worker reinicia
  Então nenhum e-mail se repete e os eventos são gravados quando o banco volta

Cenário: Cópia de segurança falha ou atrasa (RNF-24)
  Quando a última cópia falhou, ou nenhuma terminou nas últimas 26 horas
  Então um evento "falha" do componente "backup" é registrado e um e-mail é enviado
```

## Definition of Ready
- [x] Regras citadas existem em `docs/regras-de-negocio.md` (RN-39, RN-40, RN-42, RN-44) — nada inventado
- [x] Rota e esquemas no contrato: `GET /api/admin/alertas` → `PainelAlertas` (`estado`: `EstadoMonitoramento`, `verificado_em`, `eventos`: `EventoAlerta[]` com `tipo`, `componente`, `ocorrido_em`, `descricao`, `email_enviado`); sem mudança de contrato
- [x] `appsec-security` (frontend): rota só na área autenticada; 401 → `perdeuAcesso()`; descrição do evento exibida como texto; a tela não mostra nem pede segredo algum
- [x] `tech-lead`: tela contra o contrato congelado, backend em fase seguinte (decisão do Kenzo)

Decisões e limites do contrato:
- O contrato tem um único `estado` geral (não um estado por componente); o componente aparece nos eventos.
- "Não configurado" não diz o que falta (monitor ou e-mail): a tela orienta de forma geral.
- Intervalo de atualização da tela: 1 minuto, o mesmo do monitor externo do backlog do Lote 3.
- **Decisão do tech-lead (16/12/2026):** "normal" só vale com `verificado_em` de até 5 minutos atrás (5 ciclos do monitor) e no máximo 1 minuto no futuro; senão, e também quando os dados na tela envelhecem após falhas seguidas de atualização, a tela mostra "Situação desconhecida".
- Eventos ilegíveis rebaixam só "normal" (para "desconhecido"); "falha" e os demais estados não mudam, porque rebaixar uma falha conhecida esconderia o problema.
- Primeira consulta sem resposta do servidor (503/rede): "O servidor da loja não respondeu agora." — distinto do estado "Monitoramento indisponível", que é o monitor sem resposta.

## Definition of Done
- [x] Testes do frontend escritos antes (vermelho) e agora verdes
- [x] Testes do backend e do worker (unidade, contrato e PostgreSQL)
- [ ] Monitor externo, e-mail e bucket configurados na VPS (Kenzo, na publicação)
- [x] `code-reviewer`, `security-auditor` e `test-engineer` (T-08): achados importantes corrigidos; o resto está no backlog
- [x] Rastreabilidade atualizada (linha F15)
- [ ] Laudo do `quality-auditor` e checklist do `plano-funcionalidades.md` (após o backend)
