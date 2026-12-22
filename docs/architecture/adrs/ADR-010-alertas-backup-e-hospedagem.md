---
id: ADR-010
title: Alertas operacionais, monitor, backup e hospedagem
type: adr
status: aprovado
date: 2026-12-21
roles: [tech-lead, appsec-security, senior-development, qa-sdet, devops-sre]
---

# ADR-010 — Alertas operacionais, monitor, backup e hospedagem

**Status:** Aprovado pelo Kenzo em 21/12/2026, junto com o plano da T-08 (Lote 3, F15 e F18).
**Papéis:** `tech-lead` (portas e worker), `appsec-security` (segredos e backup), `senior-development`, `qa-sdet`, `devops-sre` (Compose, backup, publicação)

## 1. Contexto

O contrato v0 (ADR-002) já tinha `GET /api/admin/alertas` e a tela de Alertas já existia no painel. Faltavam:

- quem detecta as falhas da RN-40 (site fora do ar, banco inacessível, falha de cópia de segurança);
- como avisar por e-mail uma vez na abertura e uma vez na recuperação;
- o backup diário com 30 dias fora da VPS (RNF-24) e o ensaio de restauração (RNF-25);
- a verificação a cada minuto exigida pela RNF-22;
- a escolha de hospedagem (RN-43), ainda em avaliação.

O contrato OpenAPI **não muda**.

## 2. Decisões

### 2.1 Monitor no worker + monitor externo

Decisão do Kenzo: **os dois**.

- O worker (ADR-009) passa a ter duas tarefas: **monitor a cada minuto** e expurgo a cada hora. Continua um laço simples em Python, sem APScheduler. Cada tarefa tem seu próprio intervalo e sua nova tentativa (monitor: 1 minuto; expurgo: 5 minutos).
- A cada minuto o monitor confere:
  - **site**: página inicial, catálogo, um produto e a página do painel, nessa ordem, pelo Caddy (`DOGMANIA_URL_MONITORADA`);
  - **banco**: a própria leitura do estado do backup serve de teste;
  - **backup**: a última execução falhou, ou não há cópia concluída nas últimas **26 horas** (24 h + 2 h de folga).
- Abertura de alerta: site e banco depois de **2 verificações seguidas** com falha (evita alarme por um soluço de rede); backup na primeira.
- Recuperação: na primeira verificação boa depois de um alerta aberto.
- Healthcheck do worker: cada tarefa grava seu batimento quando dá certo. Saudável se o monitor deu certo há menos de 5 minutos e o expurgo há menos de 75.
- O monitor do worker roda **dentro** da VPS: se a VPS cair inteira, ele cai junto. Por isso há também um **monitor externo** grátis que confere o site de fora a cada minuto e avisa por e-mail (configurado pelo Kenzo na publicação, `docs/operacao/publicacao.md`).

### 2.2 Estado, eventos e e-mail (RN-40)

- Migração 0005: `situacoes_monitor` (uma linha por componente), `eventos_alerta` e `execucoes_backup`.
- Cada abertura e cada recuperação vira um **evento**. O e-mail sai só nesses dois momentos; enquanto o problema continuar, nada se repete.
- O alerta aberto fica gravado: se o worker reiniciar, ele não manda um novo e-mail de falha.
- Banco fora do ar: o e-mail de falha sai mesmo assim. O monitor guarda o estado na memória e num arquivo local (volume `dados_worker`); os eventos são gravados quando o banco voltar. O arquivo impede que um worker reiniciado durante a queda repita o e-mail.
- Banco travado (aceita a conexão, mas não responde): o monitor abre uma conexão nova por consulta, com prazo de 5 segundos, e trata como banco inacessível.
- A sonda não segue redirecionamentos, não usa proxy e dá no máximo 10 segundos para o corpo de cada resposta.
- Uma queda do banco também derruba o catálogo, então saem dois avisos (site e banco), cada um uma vez.
- E-mail que falhou ao enviar: nova tentativa a cada minuto, por até 24 horas; o evento mostra `email_enviado` falso até lá.
- Assuntos fixos, sem dados internos: `[Dogmania] Falha: site fora do ar`, `[Dogmania] Recuperado: site` etc. O corpo traz a hora de Brasília e um detalhe curto, sem endereço, senha ou mensagem de erro bruta.
- O destino é `DOGMANIA_EMAIL_ALERTAS` (variável de ambiente). Sem destino ou sem SMTP, o painel mostra **"Monitoramento não configurado"** (`nao_configurado`).

### 2.3 Painel de Alertas

- `GET /api/admin/alertas`: estado geral, hora da última verificação e os **30 eventos** mais recentes.
- Ordem de prioridade do estado: `desconhecido` (nunca verificou) → `indisponivel` (última verificação com mais de 5 minutos, ou no futuro) → `falha` → `nao_configurado` → `normal`.
- `repouso` existe no contrato v0, mas não é emitido: não há modo de pausa nesta versão.
- Banco fora do ar → 503 (a tela mostra que não conseguiu consultar).

### 2.4 Backup com restic

Decisão do Kenzo: **restic**.

- Serviço `backup` no Compose: imagem `postgres:16-alpine` (mesmo `pg_dump` do banco) com o binário do `restic/restic:0.20.0`.
- Uma vez por dia, a partir de `BACKUP_HORA` (padrão 03:30 de Brasília): `pg_dump -Fc` + volume de imagens → `restic backup` → `restic forget --keep-within 30d --prune` → `restic check`. O repositório é criado no primeiro backup, se o bucket já existir.
- O restic criptografa no próprio servidor com `RESTIC_PASSWORD`; o armazenamento só vê dados cifrados. A senha precisa ficar guardada **também fora da VPS** (gerenciador de senhas do Kenzo): sem ela não há restauração.
- Destino: armazenamento compatível com S3 **fora da VPS** (recomendado: Backblaze B2; ver `docs/operacao/hospedagem-precos.md`).
- Cada execução grava uma linha em `execucoes_backup` com um detalhe curto. A falha vira alerta na próxima verificação do monitor (no máximo 1 minuto), dentro da 1 hora da RNF-24.
- Falha: nova tentativa em 1 hora.
- Restauração: `dogmania-backup restaurar`, com confirmação explícita (`CONFIRMAR_RESTAURACAO=sim`). Recusa se houver conexões no banco, restaura num banco à parte e só então troca; o antigo fica como `dogmania_anterior`. Roteiro e resultado do ensaio em `docs/operacao/restauracao.md`.

### 2.5 Hospedagem (RN-43)

- Comparação com preços das páginas oficiais em `docs/operacao/hospedagem-precos.md` (21/12/2026).
- Recomendação: VPS **Magalu Cloud BV 2-4-40** (Brasil, em reais, sem fidelidade), e-mail **Resend** (grátis), armazenamento **Backblaze B2** (grátis até 10 GB) e monitor externo **HetrixTools** (grátis, 1 minuto).
- A decisão final continua do Kenzo; nada foi contratado.
- Produção usa o arquivo extra `deploy/producao/docker-compose.producao.yml`, que publica as portas 80 e 443 do Caddy para o HTTPS automático. Localmente nada muda (porta 8080).

### 2.6 Decisão em aberto: quem pode apagar as cópias

O `restic forget --prune` roda na VPS, então a chave do bucket pode apagar todas as cópias. Quem invadir a VPS apaga o sistema e o backup. Opções, para o Kenzo decidir **antes da publicação**:

1. retenção imutável no bucket (Object Lock ou versionamento de 30 dias), conferindo no provedor como ela convive com a limpeza do restic;
2. chave sem permissão de apagar na VPS, com a limpeza feita de fora, com outra chave;
3. aceitar o risco.

## 3. Dependências externas ainda não configuradas

Só o Kenzo pode criar ou contratar:

1. VPS e domínio (DNS apontando para a VPS).
2. Conta no provedor de e-mail, com SPF e DKIM no DNS do domínio, e o destino dos alertas.
3. Bucket S3 fora da VPS, chave de acesso só desse bucket e a senha do restic guardada fora da VPS.
4. Conta no monitor externo.
5. Papéis do banco sem superusuário (dívida do ADR-009): fica para antes da publicação, como item do roteiro.

Até lá o painel mostra "Monitoramento não configurado" e o backup fica desligado (o monitor avisa que não há cópia).

## 4. Consequências

- O worker passa a ser essencial: sem ele, não há alerta nem expurgo. O healthcheck mostra quando ele trava.
- O e-mail sai "pelo menos uma vez": se o worker morrer no instante entre o envio e a gravação do arquivo local, ou se o volume `dados_worker` for apagado durante uma queda do banco, um aviso pode se repetir.
- Um alerta aberto não se repete: se o e-mail de abertura for perdido por 24 horas, o aviso fica só no painel.
- A RNF-22 pede verificação independente: o monitor do worker sozinho não cumpre, por rodar na mesma VPS; o monitor externo completa.
- RPO de até 24 horas (backup diário), como pede a RNF-25. O ensaio mediu o tempo de restauração (RTO).
