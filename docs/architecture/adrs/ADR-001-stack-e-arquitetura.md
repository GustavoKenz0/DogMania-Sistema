---
id: ADR-001
title: Stack e arquitetura da reconstrução
type: adr
status: aprovado
date: 2026-12-15
roles: [tech-lead, product-owner, appsec-security, devops-sre]
---

# ADR-001 — Stack e arquitetura da reconstrução

**Status:** Aprovado (Kenzo escolheu Python + FastAPI em 15/12/2026)
**Papéis:** `tech-lead` (decisão), `product-owner` (valor e escopo), `appsec-security` (ameaças), `devops-sre` (VPS)

## 1. Contexto

- Catálogo público da Dogmania, sem conta de cliente e sem checkout; a compra começa no WhatsApp ([app.md](../../app.md)).
- Área administrativa para 2 contas (ADMIN e SUPER_ADMIN com as mesmas permissões, RN-03): produtos, categorias, imagens, auditoria de 14 dias e alertas por e-mail (RN-38, RN-40).
- Volume inicial: até 1.000 produtos ativos, 50 visitantes e 5 admins simultâneos (RNF-08). Páginas em até 3 s, busca em até 2 s (RNF-05, RNF-06), 99,5% de disponibilidade, backup diário com 30 dias e recuperação em até 8 h (RN-42).
- Foco em celular e tablet; Chrome, Brave e Edge (RN-41).
- Hospedagem prevista: **uma VPS** (RN-43). Sem orçamento de nuvem gerenciada.
- A squad em `.agents/` exige **POO, arquitetura hexagonal (Ports & Adapters), TDD e rastreabilidade**, com exemplos em Python (`pytest`, SQLAlchemy, `test_*.py`).
- O trabalho será feito por vários threads em paralelo, então os contratos entre as partes precisam ser fixados cedo.

## 2. Decisão

### 2.1 Stack

| Camada | Escolha | Por quê |
| --- | --- | --- |
| Backend | **Python + FastAPI**, tipado (mypy), em arquitetura hexagonal | Combina com a squad (pytest, SQLAlchemy, POO); OpenAPI gerado automaticamente vira o contrato entre threads; leve o bastante para uma VPS pequena |
| Domínio | Classes Python puras (entidades e Value Objects: `Preco`, `Descricao`, `Selo`, `NomeCategoria`) | Regras RN-05 a RN-21 testáveis sem banco nem web |
| Banco | **PostgreSQL** | Transações para "nada parcialmente salvo" (RNF-20), restrições `UNIQUE` contra duplicação (RNF-21), busca sem acento e sem caixa (`unaccent` + índice trigram) para RN-23 |
| Persistência | SQLAlchemy 2 (adaptador de saída) + Alembic (migrações) | ORM fica fora do domínio, como pedem as regras |
| Frontend | **React + TypeScript + Vite** (SPA), React Router | Estados de carregamento/vazio/erro (F17) e menu acessível (F02) ficam mais simples num SPA; build estático servido pelo proxy |
| Estilo | CSS com design tokens (variáveis CSS) definidos pelo `product-design` | Contraste e foco visíveis (RNF-27, RNF-28) num lugar só |
| Testes | pytest (unitário, integração com Postgres real em container), Vitest + Testing Library, **Playwright** (E2E e regressão, Chrome/Edge e viewports de celular/tablet), axe-core (acessibilidade), k6 (carga RNF-08) | Cobre unitário, caixa preta, caixa branca, integração e regressão do plano |
| Proxy e HTTPS | **Caddy** | HTTPS automático, cabeçalhos de segurança, cache das imagens e do build |
| Execução | **Docker Compose** na VPS: `caddy`, `api`, `worker`, `postgres` | Um comando para subir e para voltar à versão anterior (RNF-35) |
| Tarefas agendadas | `worker` com agendador simples (APScheduler; na T-07 virou um laço simples, ver ADR-009) | Expurgo da auditoria após 14 dias, monitor de saúde e alertas, verificação do backup |
| E-mail | Porta `NotificadorEmailPort`; adaptador SMTP de um provedor transacional | Endereço do responsável vem de configuração (RN-40), nunca do código |
| Imagens | Upload JPG/PNG/WebP até 5 MB (RN-14), validado pelo conteúdo e regravado em WebP com Pillow, guardado em volume da VPS | Remove metadados e conteúdo malicioso; entra no backup |
| CI | GitHub Actions: lint, mypy, testes, build, Gitleaks, pip-audit, npm audit, Trivy na imagem | Quality gates das regras de orquestração |

As versões estáveis atuais de cada ferramenta são fixadas no Lote 0 e atualizadas por PR.

### 2.2 Arquitetura do backend (Ports & Adapters)

```
backend/src/dogmania/
  domain/          entidades e Value Objects, exceções de domínio (sem FastAPI, sem SQLAlchemy)
  application/
    ports/in/      casos de uso (ex.: CadastrarProduto, AlterarDisponibilidade, ExcluirCategoria)
    ports/out/     ProdutoRepositoryPort, CategoriaRepositoryPort, AuditoriaPort,
                   UnitOfWorkPort, ArmazenamentoImagemPort, NotificadorEmailPort,
                   RelogioPort, SessaoAdminPort
    use_cases/     implementação dos casos de uso, recebendo as portas pelo construtor
  adapters/
    inbound/http/  rotas FastAPI, DTOs, autorização (dependência require_admin)
    outbound/      SQLAlchemy, armazenamento de imagens, SMTP, relógio do sistema
  bootstrap.py     composição (injeção de dependências)
```

Regras que valem para todos os lotes:

1. Cada mutação (produto, categoria, disponibilidade, exclusão) grava o **registro de auditoria na mesma transação** (`UnitOfWorkPort`). Falha desfaz os dois (RNF-20, RN-38).
2. Toda rota `/api/admin/*` passa por `require_admin`, que confere a sessão no servidor e a conta ativa a cada requisição (RN-39, anti-IDOR).
3. Rotas públicas só leem produtos **À venda** por uma consulta dedicada (`CatalogoPublicoPort`); o admin usa outra. Isso impede vazar item Sem estoque (RN-19, RNF-19).
4. Criação de produto aceita uma **chave de idempotência** enviada pelo formulário, contra duplo envio (RNF-21).
5. Dados da loja (RN-35) ficam num único módulo de configuração, servido em `/api/loja`.

### 2.3 Autenticação (F07)

- Sessão no servidor (tabela de sessões), cookie `HttpOnly`, `Secure`, `SameSite=Strict`; sem JWT no navegador.
- Senhas com Argon2id. Limite de tentativas por IP e por conta, com bloqueio temporário (RF-COM-03, RNF-14).
- Proteção CSRF por token duplo nas rotas de escrita.
- Mensagem única para usuário inexistente, senha errada e conta inativa (não revela a conta).
- Recuperação de senha por link de uso único com validade curta, enviado por e-mail (RNF-12).
- As 2 contas são criadas por comando de linha na VPS; não existe cadastro público.

### 2.4 Implantação na VPS

```mermaid
graph LR
  V[Visitante / Admin<br/>celular, tablet, PC] -->|HTTPS| C[Caddy<br/>build React + /imagens]
  C -->|/api| A[api FastAPI]
  A --> P[(PostgreSQL)]
  A --> I[/volume de imagens/]
  W[worker<br/>expurgo, monitor, backup check] --> P
  W -->|SMTP| E[Provedor de e-mail]
  B[backup diário<br/>pg_dump + imagens] --> O[(Armazenamento externo<br/>compatível com S3, 30 dias)]
  M[Monitor externo<br/>1 verificação/min] -->|HTTPS| C
  W -->|lê| M
```

- VPS sugerida: 2 vCPU e 2 a 4 GB de RAM, em data center no Brasil (latência para Maringá). O provedor é escolhido no Lote 3.
- Backup diário criptografado do banco e das imagens para armazenamento **fora da VPS**, com 30 dias de retenção (RNF-24); restauração ensaiada antes do lançamento e a cada trimestre (RNF-25).
- Monitor externo verifica home, catálogo, detalhe e login a cada minuto (RNF-22). O `/health/live` diz que o serviço responde; o `/health/ready` diz que o catálogo está pronto (F18).
- Firewall só com 80, 443 e SSH por chave; atualizações automáticas de segurança do sistema operacional.
- Deploy por tag de imagem: a versão anterior fica disponível para voltar com um comando (RNF-35). Nenhum deploy em produção sem o ok do Kenzo.

## 3. Alternativas consideradas

| Alternativa | Por que não agora |
| --- | --- |
| TypeScript em tudo (Node/NestJS + React) | Uma linguagem só, mas foge dos exemplos e ferramentas da squad (pytest, SQLAlchemy). Boa opção se Kenzo preferir TypeScript |
| Java + Spring Boot + React | Forte em POO, mas pesa mais na VPS (memória) e demora mais no ciclo de testes |
| Next.js com renderização no servidor | Melhor para busca orgânica no Google, mas mistura regra de negócio com a camada web e complica a arquitetura hexagonal. Se aparecer no Google virar prioridade, revisar com um ADR novo (pré-renderização das páginas públicas) |
| Banco SQLite | Simples, mas sem concorrência boa para admin + worker e sem busca sem acento pronta |
| Nuvem gerenciada (PaaS) | A loja escolheu VPS (RN-43) |

## 4. Consequências

**Positivas**
- Domínio testável sem banco; threads paralelos trabalham contra portas e contrato OpenAPI congelados no Lote 0.
- Um único servidor barato roda tudo; Compose facilita voltar versão.
- Segurança por padrão: sessão no servidor, auditoria transacional, consultas públicas separadas.

**Negativas e riscos**
- SPA não é ideal para aparecer no Google; mitigação: título e descrição por rota e `sitemap.xml`; revisitar se for prioridade.
- Uma VPS é ponto único de falha; 99,5% depende do provedor. Mitigação: monitor externo, backup fora da VPS, restauração ensaiada e meta revista se o provedor não sustentar (RNF-22).
- Duas linguagens (Python e TypeScript) no repositório.

## 5. Segurança — modelo STRIDE resumido (`appsec-security`)

| Ameaça | Onde | Mitigação |
| --- | --- | --- |
| Spoofing | Login admin | Argon2id, limite de tentativas, sessão no servidor, cookie seguro |
| Tampering | Formulários e IDs na URL | Validação no domínio e no servidor, `require_admin` em toda rota privada, CSRF |
| Repudiation | Mudanças no catálogo | Auditoria na mesma transação, sem edição pelo painel |
| Information disclosure | Erros, catálogo público | Erros genéricos ao cliente, logs sem senha/token, consultas públicas só de itens À venda |
| Denial of service | Upload e busca | Limite de 5 MB, limite de requisições no Caddy e na API, paginação obrigatória |
| Elevation of privilege | Painel | Sem cadastro público de contas; conta inativa é recusada a cada requisição |

Imagem por endereço HTTPS (RN-14): o servidor **não baixa** a URL (evita SSRF); ela é só validada (HTTPS, tamanho do texto) e exibida pelo navegador.

## 6. Pendências

- ~~Linguagem do backend~~: Python + FastAPI, confirmado por Kenzo em 15/12/2026.
- ~~Aparecer no Google é prioridade?~~ Não é prioridade agora (Kenzo, 15/12/2026). Mantém-se o SPA, com título e descrição por rota e `sitemap.xml`; se virar prioridade, revisar com um ADR novo.
- **Lote 3:** provedor da VPS, provedor de e-mail e armazenamento externo dos backups.
- **`legal-counsel`:** política de privacidade antes do lançamento (RNF-17, RNF-18).
