# Roteiro de publicação e retorno de versão (ADR-001, ADR-010)

**Nada aqui foi executado em produção.** Publicar só com o ok explícito do Kenzo.
Comandos para a VPS (Linux, usuário com sudo). `$C` abrevia o Compose de produção:

```sh
C="docker compose -f docker-compose.yml -f deploy/producao/docker-compose.producao.yml"
```

## 1. Antes da primeira publicação (uma vez)

### 1.1 Contas e serviços (só o Kenzo)

| Item | O que fazer | Onde fica |
|---|---|---|
| VPS | Contratar (recomendação em `hospedagem-precos.md`). Ubuntu LTS. | — |
| Domínio | Registro A (e AAAA, se houver IPv6) apontando para a VPS. | DNS |
| E-mail | Conta no provedor; domínio verificado com SPF e DKIM; usuário SMTP. | `.env` da VPS |
| Destino dos alertas | E-mail do responsável pela loja. | `DOGMANIA_EMAIL_ALERTAS` |
| Bucket de backup | Bucket privado fora da VPS; chave de acesso **só desse bucket**. Antes, decidir a proteção contra apagar as cópias (ADR-010, 2.6). | `.env` da VPS |
| Senha do restic | Gerar (`openssl rand -base64 32`) e guardar **também** no gerenciador de senhas. Sem ela, nenhuma cópia pode ser restaurada. | `.env` da VPS + cofre |
| Monitor externo | Conta no HetrixTools (ou plano B) — seção 4. | — |

### 1.2 Endurecer a VPS

1. Atualizar o sistema e ligar as atualizações de segurança automáticas (`unattended-upgrades`).
2. Entrar só por chave SSH: `PasswordAuthentication no` e `PermitRootLogin no`.
3. Firewall: liberar só 22 (SSH), 80 e 443 (`ufw allow OpenSSH`, `ufw allow 80,443/tcp`, `ufw allow 443/udp`, `ufw enable`). O PostgreSQL **não** publica porta. Atenção: o Docker publica portas por fora do `ufw`; nenhum serviço novo com `ports:` sem revisão.
4. Instalar o Docker Engine e o plugin Compose pelo repositório oficial do Docker.
5. Limitar os logs do Docker em `/etc/docker/daemon.json`: `{"log-driver": "json-file", "log-opts": {"max-size": "10m", "max-file": "5"}}`.
6. Instalar o `fail2ban` para o SSH; com IP fixo, liberar a porta 22 só para ele.
7. Criar um usuário de serviço no grupo `docker`. Lembrar: quem está no grupo `docker` equivale a root.

### 1.3 Papéis do banco (dívida do ADR-009)

Antes de abrir o site ao público, separar os usuários do banco: a migração segue com o dono; a API passa a um papel **sem superusuário**, com só `SELECT` e `INSERT` em `registros_auditoria`; o worker, com `SELECT` e `DELETE` nela. Isso exige mudança no Compose e na migração (tarefa própria, ainda não feita). Até lá, o trigger da auditoria protege contra erro de programa, não contra quem tem a senha do banco.

### 1.4 Arquivo `.env` da VPS

Copiar `.env.example` para `.env` (`chmod 600 .env`) e preencher:

```sh
POSTGRES_PASSWORD=<gerada: openssl rand -base64 32>
DOGMANIA_AMBIENTE=producao
DOGMANIA_URL_SITE=https://<domínio>
DOGMANIA_URL_MONITORADA=https://<domínio>
SITE_ADDRESS=<domínio>
DOGMANIA_SMTP_HOST=<provedor>
DOGMANIA_SMTP_PORTA=587
DOGMANIA_SMTP_USUARIO=<usuário>
DOGMANIA_SMTP_SENHA=<senha>
DOGMANIA_SMTP_REMETENTE=Dogmania <nao-responda@<domínio>>
DOGMANIA_EMAIL_ALERTAS=<e-mail do responsável>
RESTIC_REPOSITORY=s3:https://<endpoint>/<bucket>
RESTIC_PASSWORD=<do cofre>
BACKUP_S3_CHAVE_ID=<id>
BACKUP_S3_CHAVE_SECRETA=<segredo>
```

`DOGMANIA_TOKEN_ADMIN_DESENVOLVIMENTO` fica **vazio** em produção. O `.env` nunca vai para o Git. Não cole a saída de `docker compose config` em chamados: ela mostra as senhas.

## 2. Publicar uma versão

1. Conferir que o CI da `main` está verde no commit a publicar.
2. Na VPS, se já houver versão no ar, **fazer uma cópia antes**:
   ```sh
   $C run --rm --no-deps backup agora
   ```
3. Anotar a versão que está no ar (para o retorno): `git rev-parse HEAD > ../versao-anterior`.
4. Trazer a nova versão: `git fetch origin && git checkout <commit ou tag>`; `git rev-parse HEAD` tem de ser o commit aprovado, com CI verde.
5. Construir e subir: `$C up -d --build --wait`. A migração (`migrar`) roda antes da API e do worker; se ela falhar, a API não sobe e a versão anterior segue parada — vá ao retorno (seção 3).
6. Conferir:
   - `$C ps`: todos `healthy` ou `running`; `migrar` com saída 0;
   - `curl -fsS https://<domínio>/health/ready`;
   - abrir a página inicial, um produto e o login do painel;
   - `bash scripts/verificar-cabecalhos.sh https://<domínio>`;
   - no painel, tela **Alertas**: estado "Normal" em até 2 minutos.
7. Registrar a publicação (data, commit, quem aprovou) em `docs/coordenacao.md`.

**Primeira publicação:** criar o administrador inicial conforme ADR-003 e rodar um backup na hora (`$C run --rm backup agora`); depois conferir em Alertas que o backup está em dia.

## 3. Retorno de versão

### 3.1 A nova versão não tem migração nova

```sh
git checkout "$(cat ../versao-anterior)"
$C up -d --build --wait
```

### 3.2 A nova versão trouxe migração nova

O código antigo não conhece colunas ou tabelas novas. Escolha um caminho:

1. **Desfazer a migração** (sem perda de dados posteriores, quando a migração tem `downgrade` seguro). Ainda com o código **novo**:
   ```sh
   $C stop api worker
   $C run --rm migrar python -m dogmania.migrar desfazer <revisão anterior>
   git checkout "$(cat ../versao-anterior)"
   $C up -d --build --wait
   ```
   As revisões são os números no início dos arquivos de `backend/src/dogmania/adapters/outbound/sqlalchemy/alembic/versions/` (`0004`, `0005`...). A revisão anterior é a última que existe na versão antiga.
2. **Restaurar a cópia feita no passo 2 da publicação** (perde o que mudou depois dela): voltar o código como em 3.1 e seguir `restauracao.md`.

Depois do retorno, repetir as conferências do passo 6 e registrar o motivo em `docs/coordenacao.md`.

## 4. Monitor externo (RNF-22)

O worker confere o site a cada minuto, mas de dentro da VPS. O monitor externo cobre a VPS inteira fora do ar.

1. Criar a conta (HetrixTools grátis; plano B UptimeRobot Solo).
2. Criar 4 monitores HTTP(S) a cada **1 minuto**, esperando resposta 200:
   - `https://<domínio>/` (página inicial);
   - `https://<domínio>/api/produtos?tamanho=1` (catálogo);
   - `https://<domínio>/api/produtos/<id de um produto que não será excluído>` (produto);
   - `https://<domínio>/dogmania-painel` (acesso administrativo).
3. Avisos por e-mail para o mesmo destino de `DOGMANIA_EMAIL_ALERTAS`; confirmar que o plano grátis manda e-mail.
4. Usar o relatório mensal de disponibilidade do serviço para medir a meta de 99,5%, descontando as manutenções avisadas com 24 horas de antecedência.
5. Teste: parar o Caddy por 3 minutos (`$C stop caddy`) e conferir que chegam o aviso de falha do monitor externo e, pelo worker, o e-mail "[Dogmania] Falha: site fora do ar"; subir de novo e conferir os avisos de recuperação.

## 5. Rotina

| Quando | O quê |
|---|---|
| Todo dia | Backup automático às 03:30; alerta se falhar ou atrasar 26 horas. |
| Toda semana | Olhar a tela Alertas e `$C logs --since 168h worker backup | grep -i falh`. |
| Todo mês | Disponibilidade do monitor externo; atualizações da VPS. |
| Todo trimestre e antes do lançamento | Ensaio de restauração (`restauracao.md`). |
| A cada 90 dias | Entrar no HetrixTools (exigência do plano grátis). |
