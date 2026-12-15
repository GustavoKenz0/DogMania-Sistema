---
id: ADR-003
title: Acesso administrativo (Lote 1A — F07)
type: adr
status: proposto
date: 2026-12-15
roles: [tech-lead, appsec-security, senior-development, qa-sdet]
---

# ADR-003 — Acesso administrativo (Lote 1A)

**Status:** Proposto (aprovação junto com o Lote 1A)
**Papéis:** `appsec-security` (líder do lote), `tech-lead` (contrato e portas), `senior-development`, `qa-sdet`

## 1. Contexto

A [ADR-001](ADR-001-stack-e-arquitetura.md) (seção 2.3) fixou sessão no servidor, Argon2id, limite de tentativas, CSRF e recuperação por e-mail. As regras fixam só a expiração por inatividade (RN-44: 2 horas) e o limite por IP (RF-COM-03: 10 tentativas em 5 minutos, contando as aceitas). Este registro fixa o resto e as mudanças no que o Lote 0 congelou ([ADR-002](ADR-002-contrato-v0-e-portas.md)).

## 2. Decisões

### 2.1 Sessão

| Item | Decisão |
| --- | --- |
| Token | 32 bytes aleatórios (`secrets.token_urlsafe`), só no cookie; no banco fica o SHA-256 |
| Cookie | `dogmania_sessao`, `HttpOnly`, `SameSite=Strict`, `Path=/api/admin`, `Secure` (desligável só fora de produção por `DOGMANIA_COOKIE_SEGURO=false`), sem `Max-Age` |
| Expiração | Deslizante: cada requisição admin válida empurra `expira_em` para agora + 2 h (RN-44). Não há renovação depois de vencer (RF-ADM-02) |
| Conta | A cada requisição a sessão só vale se a conta estiver ativa (RNF-11) |
| CSRF | `csrf = SHA-256("csrf|" + token)`. Quem não tem o cookie (HttpOnly) não consegue calcular; não precisa de coluna nova. Comparação em tempo constante |
| Falha de infraestrutura | `require_admin` e o login respondem **503 `servico_indisponivel`**, nunca 401: falha não pode parecer senha errada (F07) |
| Fixação de sessão | Login sempre cria um token novo gerado pelo servidor |
| Troca de senha | Encerra todas as sessões abertas da conta |

### 2.2 Credenciais e mensagens

- Argon2id (`argon2-cffi`, parâmetros padrão da biblioteca, RFC 9106 perfil de baixa memória). Hash antigo é refeito no login se os parâmetros mudarem.
- E-mail normalizado (sem espaços de borda, minúsculo), até 254 caracteres.
- **Senha nova:** de 12 a 128 caracteres, não pode ser só espaços. Sem regras de composição (NIST SP 800-63B).
- Conta inexistente, senha errada e conta inativa recebem **a mesma resposta** (401 `credenciais_invalidas`). Para não revelar a conta pelo tempo de resposta, o login confere um hash fictício quando a conta não existe.
- Senha, token de sessão e token de recuperação nunca vão para log, auditoria ou resposta.

### 2.3 Limite de tentativas (`LimitadorTentativasPort`)

| Chave | Limite | Conta | Base |
| --- | --- | --- | --- |
| IP de origem no login | 10 em 5 min | Todas as tentativas, aceitas ou não | RF-COM-03 |
| E-mail no login | 10 falhas em 15 min | Só falhas; vale para e-mail existente ou não | ADR-001 (por conta) |
| IP de origem na recuperação | 5 pedidos em 15 min | Todos | RNF-14 |

- Ao passar do limite: 429 `muitas_tentativas`, cabeçalho `Retry-After` em segundos, sem conferir a senha.
- Adaptador em memória **por instância** (RF-COM-03 aceita isso; a VPS roda uma instância da API). O IP vem do Uvicorn com `--proxy-headers`; a API só é alcançável pelo Caddy.

### 2.4 Recuperação de senha

- Link de uso único, válido por **30 minutos**. Token aleatório de 32 bytes; no banco fica o SHA-256 (tabela nova `recuperacoes_senha`, migração `0002`).
- Novo pedido invalida os links anteriores da conta.
- Resposta sempre 202, exista ou não a conta, esteja ativa ou não; conta inativa não recebe e-mail.
- O link aponta para `DOGMANIA_URL_SITE` + `/dogmania-painel/redefinir-senha#token=...`. O token vai no fragmento (`#`), que o navegador não envia ao servidor nem a terceiros.
- Envio por `NotificadorEmailPort` com adaptador SMTP genérico (`DOGMANIA_SMTP_*`). O provedor é escolhido no Lote 3. Sem SMTP configurado, fora de produção, o e-mail vai para o log **sem** o token ser registrado em produção.

### 2.5 Contas

- Não há cadastro público (RF-ADM-01). As 2 contas são criadas, ativadas, desativadas e têm a senha trocada por linha de comando: `python -m dogmania.contas criar|ativar|desativar|senha` (a senha é lida sem eco, nunca por argumento).
- O token de desenvolvimento do Lote 0 (`DOGMANIA_TOKEN_ADMIN_DESENVOLVIMENTO`) continua só no modo em memória (sem banco), que já é proibido em produção. Com banco, o acesso é só pelo login real.

### 2.6 Mudanças no que foi congelado no Lote 0

| Onde | Mudança | Compatível? |
| --- | --- | --- |
| Contrato OpenAPI | Resposta `503` documentada nas rotas de sessão e de senha; `Retry-After` no 429. O 503 também pode vir de qualquer rota admin (falha ao validar a sessão) | Sim, só acrescenta |
| `SessaoAdminPort` | Novos métodos `obter(token, agora) -> SessaoAtiva` (admin, CSRF e expiração, para `GET /api/admin/sessao`) e `encerrar_da_conta(conta_id)`; `validar` passa a ser derivado de `obter` | Sim, assinatura de `validar` mantida |
| `UnitOfWorkPort` | Ganha `contas` e `recuperacoes` (troca de senha e consumo do link na mesma transação) | Sim, só acrescenta |
| Portas novas | `ContaAdminRepositoryPort`, `RecuperacaoSenhaRepositoryPort`, `HasherSenhaPort`, `LimitadorTentativasPort` | — |
| Banco | Migração `0002_recuperacoes_senha` | Sim |
| Dependência | `argon2-cffi` | — |

## 3. STRIDE do lote (`appsec-security`)

| Ameaça | Vetor | Mitigação | Teste |
| --- | --- | --- | --- |
| Spoofing | Adivinhar senha | Argon2id, limites da 2.3 | `test_api_sessao.py::TestLimite*` |
| Spoofing | Roubo do cookie por XSS | `HttpOnly`, CSP do Caddy | cabeçalho do cookie |
| Tampering | CSRF em escrita | `SameSite=Strict` + `X-CSRF-Token` | `TestSair`, `test_api_fundacao.py` |
| Repudiation | Quem fez a ação | `AdminAutenticado.conta_id` vai para a auditoria (Lote 2C) | — |
| Information disclosure | Enumerar contas | Mesma resposta e tempo parecido; 202 fixo na recuperação | `TestEntrar::test_mesma_resposta*` |
| Information disclosure | Vazamento do banco | Só hashes de senha, sessão e link | `test_repositorios_acesso_sql.py` |
| Denial of service | Login como amplificador de CPU (Argon2) | Limite por IP antes de conferir a senha | `TestLimite*` |
| Elevation of privilege | Conta desativada segue usando sessão | Conta ativa conferida a cada requisição | `test_conta_desativada_*` |

## 4. Consequências

- Os Lotes 2A, 2B, 2C e 3 recebem `AdminAutenticado` real no `require_admin`, sem mudar nada no seu código.
- O limite em memória zera quando a API reinicia; aceitável para uma instância. Se a API passar a rodar com várias instâncias, trocar o adaptador por um no banco.
- Sessões vencidas ou encerradas e links usados ficam na tabela. A limpeza periódica entra no `worker` junto com o expurgo da auditoria (Lote 2C/3).
