---
id: BACKLOG
title: Backlog ordenado da reconstrução (F01–F18, sem F16)
type: backlog
status: proposto
date: 2026-12-15
roles: [product-owner, tech-lead, scrum-master]
---

# Backlog da reconstrução — Dogmania

Ordenado pelo `product-owner` (valor para a loja e para o cliente, risco e dependências) e organizado pelo `tech-lead` em **lotes**. Lotes do mesmo nível rodam **em paralelo, cada um em um thread**. Arquitetura e stack: [ADR-001](../architecture/adrs/ADR-001-stack-e-arquitetura.md). Regras: [regras-de-negocio.md](../regras-de-negocio.md) (fonte oficial). Prompts e testes exigidos de cada função: [plano-funcionalidades.md](../plano-funcionalidades.md).

## Visão do produto (`product-owner`)

**Para** tutores de pets de Maringá **que** querem ver o que a Dogmania tem antes de ir à loja ou chamar no WhatsApp, **o** catálogo Dogmania **é** uma vitrine online **que** mostra produtos À venda com preço e leva direto à conversa com a loja. **Diferente de** mandar fotos pelo WhatsApp, a equipe atualiza o catálogo uma vez num painel simples e seguro.

Prioridade (MoSCoW): todas as funções F01–F18 restantes são **Must** para o lançamento, porque as regras de 14/12/2026 já as fecharam. A ordem abaixo é de execução, não de corte.

## Mapa de dependências

```mermaid
graph TD
  L0[Lote 0 — Fundação] --> L1A[1A Acesso admin<br/>F07]
  L0 --> L1B[1B Catálogo público<br/>F04 F05 F06]
  L0 --> L1C[1C Categorias<br/>F03]
  L0 --> L1D[1D Navegação e estados<br/>F01 F02 F17]
  L1A --> L2A[2A Lista e estado no painel<br/>F08 F11 F12]
  L1A --> L2B[2B Cadastro, edição e imagem<br/>F09 F10 F13]
  L1A --> L2C[2C Auditoria<br/>F14]
  L1C --> L2B
  L1A --> L3[3 Operação e VPS<br/>F15 F18]
  L2A --> L4[4 Endurecimento e lançamento]
  L2B --> L4
  L2C --> L4
  L3 --> L4
  L1B --> L4
  L1D --> L4
```

## Lote 0 — Fundação (sozinho, primeiro)

**Objetivo:** esqueleto rodando e **contratos congelados** para os lotes seguintes trabalharem em paralelo sem se bloquear.

- Monorepo `backend/` (FastAPI hexagonal) e `frontend/` (React + TS + Vite); Docker Compose local com Postgres.
- Domínio inicial: `Produto`, `Categoria`, `Subcategoria`, Value Objects `Preco` (até R$ 500.000,00, 2 casas), `Descricao` (até 5.000), `Selo` (até 30), `NomeCategoria` (único, diferente de "Todos"), estado À venda / Sem estoque.
- Todas as **portas** da ADR-001 (seção 2.2) declaradas, com adaptadores em memória para testes; `require_admin` como dependência com implementação falsa até o 1A.
- Esquema do banco e migração inicial; semente com as 8 categorias e a taxonomia da seção 8 das regras.
- **Contrato OpenAPI** v0 de todas as rotas públicas e admin (congelado; mudanças por PR com o `tech-lead`).
- Módulo único com os dados da loja (RN-35).
- Design tokens, layout base e componentes de estado (carregando, vazio, erro com nova tentativa) — `product-design`.
- CI: lint, mypy, pytest, Vitest, build, Gitleaks, pip-audit, npm audit. `/health/live` e `/health/ready` básicos.
- `docs/backlog/user-stories/` com o modelo de história e o grafo de rastreabilidade inicial.

| Papel | Atuação |
| --- | --- |
| Dev | `senior-development` (domínio e portas), `devops-sre` (Compose e CI) |
| QA | `qa-sdet` (estrutura de testes, Postgres de teste, Playwright configurado) |
| Revisor | `code-reviewer` |
| Segurança | `appsec-security` (pipeline de segurança, cabeçalhos, segredos) |
| Apoio | `tech-lead` (contratos), `product-design` (tokens), `technical-writing` (C4 e README), `quality-auditor` (DoD) |

## Lote 1 — em paralelo, depois do Lote 0

### 1A — Acesso administrativo · F07
Login por e-mail e senha, sessão no servidor, sair, expiração, conta inativa, limite de tentativas, recuperação de senha por e-mail, comando para criar as 2 contas. Substitui o `require_admin` falso pelo real.
- Dev: `senior-development` · QA: `qa-sdet` · Revisor: `code-reviewer` · **Segurança: `appsec-security` (líder do lote)**

### 1B — Catálogo público · F04, F05, F06
Listagem só de itens À venda, busca sem caixa e sem acento combinada com categoria e subcategoria, paginação que preserva filtros, card, página do produto, relacionados só da mesma categoria (até 4), WhatsApp com mensagem pronta, rodapé com dados oficiais.
- Dev: `mid-development` · QA: `qa-sdet` · Revisor: `code-reviewer` · Segurança: `appsec-security` (consultas parametrizadas, nada de item Sem estoque vazando) · Apoio: `product-design`

### 1C — Categorias e subcategorias · F03
Leitura pública da taxonomia e CRUD admin de categorias e subcategorias: nome único e diferente de "Todos", renomear atualiza produtos, excluir só sem produtos vinculados (informando quantos), auditoria na mesma transação, associação compartilhada explícita (RN-12).
- Dev: `mid-development` · QA: `qa-sdet` · Revisor: `code-reviewer` · Segurança: `appsec-security` (rotas admin)
- Usa o `require_admin` falso até o 1A entrar; os testes de autorização são refeitos com o real no Lote 4.

### 1D — Navegação, home e estados · F01, F02, F17
Home com banners, até 4 destaques automáticos (mais recentes À venda), carrossel de 6 s com pausa e controles por teclado e toque; cabeçalho com categorias vindas do cadastro e menu acessível; rotas diretas que preservam filtros; estados carregando/sucesso/vazio/falha/indisponível em todas as páginas.
- Dev: `mid-development` (frontend) · QA: `qa-sdet` (Playwright, celular e tablet primeiro) · Revisor: `code-reviewer` · Segurança: `appsec-security` (CSP, links externos) · **Apoio: `product-design` (acessibilidade WCAG AA)**
- Trabalha contra o contrato OpenAPI com respostas simuladas enquanto 1B e 1C não terminam.

## Lote 2 — em paralelo, depois do 1A (2B também depois do 1C)

### 2A — Lista e estado no painel · F08, F11, F12
Lista admin com busca e filtro Todos/À venda/Sem estoque e contagens; trocar disponibilidade sem apagar; exclusão definitiva com confirmação que identifica o produto.
- Dev: `mid-development` · QA: `qa-sdet` · Revisor: `code-reviewer` · Segurança: `appsec-security` (IDOR, CSRF)
- Situação (20/12/2026): frontend e backend prontos. Backend na T-06; laudos em US-F08, US-F11 e US-F12.

### 2B — Cadastro, edição e imagem · F09, F10, F13
Formulário com validação por campo igual na tela e no servidor, idempotência contra duplo envio, edição que preserva subcategoria legada, upload JPG/PNG/WebP até 5 MB com prévia, reprocessado em WebP; imagem por URL HTTPS sem o servidor baixar.
- Dev: `senior-development` (upload e idempotência) + `mid-development` (formulário) · QA: `qa-sdet` · Revisor: `code-reviewer` · **Segurança: `appsec-security` (upload de arquivo é o ponto de maior risco)**

### 2C — Auditoria · F14
Registro na mesma transação de cada mutação (produtos e categorias, antes e depois, conta), tela de Histórico com filtro por período, ação e item, expurgo automático após 14 dias no `worker`, sem edição.
- Dev: `mid-development` · QA: `qa-sdet` (expurgo com `RelogioPort` controlado) · Revisor: `code-reviewer` · Segurança: `appsec-security` (sem credenciais no registro)

## Lote 3 — Operação e VPS · F15, F18 (em paralelo com o Lote 2, depois do 1A)

Tela de Alertas com estados normal/falha/repouso/desconhecido/não configurado/indisponível; e-mail no início e no fim de cada problema, sem repetir; monitor externo de 1 minuto; backup diário fora da VPS com aviso de falha; restauração ensaiada; escolha do provedor de VPS, e-mail e armazenamento; roteiro de deploy e de volta de versão; documentação de operação (F18).
- Dev: `devops-sre` (líder) + `mid-development` (tela e regras de alerta) · QA: `qa-sdet` (falhas simuladas, k6 para RNF-08) · Revisor: `code-reviewer` · Segurança: `appsec-security` (endurecimento da VPS, segredos)
- **Nada vai para produção sem o ok do Kenzo.**

## Lote 4 — Endurecimento e lançamento (depois de todos)

Regressão E2E completa em Chrome, Edge e Brave, celular e tablet primeiro; auditoria de acessibilidade; medição de RNF-05/06/07; teste de carga; varredura dinâmica (OWASP ZAP); revisão dos testes de autorização de 1C com o login real; política de privacidade; auditoria final da rastreabilidade e checklists do plano marcados.
- QA: `qa-sdet` · Segurança: `appsec-security` · Revisor: `code-reviewer` · Auditoria: **`quality-auditor` (laudo de DoD)** · Apoio: `product-design`, `legal-counsel`, `technical-writing`, `tech-lead` (aprovação final)

## Como cada lote roda (handoffs de `.agents/rules/agent_orchestration.md`)

1. `requirements-engineering` + `technical-writing`: uma história por função em `docs/backlog/user-stories/US-Fxx.md`, com BDD nas 4 dimensões e frontmatter, e o grafo atualizado.
2. `tech-lead` + `appsec-security`: confere o DoR; mudança de contrato ou porta só com ADR.
3. `qa-sdet`: testes primeiro, falhando (Red).
4. Dev do lote: implementa até ficar verde (Green), respeitando a hexagonal.
5. `code-reviewer`: revisão com apontamentos Bloqueante / Sugestão.
6. `quality-auditor`: rastreabilidade e DoD; marca o checklist da função em `plano-funcionalidades.md`.
7. `tech-lead`: aprova o PR para o Kenzo fazer o merge. Nunca push direto na `main`, nunca deploy sem ok.

**Limite de WIP (`scrum-master`):** no máximo 4 lotes abertos ao mesmo tempo; um lote só fecha com o PR aprovado.

## Pendências de negócio

- Nenhuma bloqueia o Lote 0. A exclusão de categoria só quando vazia já está na RN-10 (versão 2).
- Antes do lançamento (RNF, seção 8): volume real de produtos e acessos, dados de clientes tratados (hoje nenhum), responsáveis por segurança e operação.
- Antes de publicar a política de privacidade (Lote 4): razão social e CNPJ, canal de privacidade, quem pode consultar os dados, bases legais, prazos de guarda, fornecedores e data de validade. Lista completa em [US-L4](user-stories/US-L4-politica-de-privacidade.md). A premissa "dados de clientes: hoje nenhum" precisa ser revista: os logs da API registram IP e termo buscado.

## Débitos técnicos registrados

- ~~`#debito-tecnico` RF-COM-04 (3º critério), atualização periódica do catálogo aberto~~ — resolvido em 17/12/2026: o catálogo relê os produtos a cada 60 s com a aba visível (ADR-006 §2.7).
- ~~`#debito-tecnico` S7 do Lote 1D: ao receber o aviso de outra aba, manter os dados na tela enquanto relê~~ — resolvido em 17/12/2026 com `useRecurso.atualizar` nos ouvintes públicos (ADR-006 §2.7).
- ~~`#debito-tecnico` S9/11a dos Lotes 1B e 1D: `GET /api/loja` pedido até três vezes por página~~ — resolvido em 17/12/2026: `ProvedorLoja` no `Layout` público faz uma solicitação para cabeçalho, páginas e rodapé (ADR-006 §2.8).
- `#debito-tecnico` Imagens em `/imagens/<chave>` seguem servidas e em cache depois de Sem estoque (ADR-004 §4, risco aceito). Imagens enviadas e nunca usadas, ou trocadas, também ficam no volume: limpeza com prazo, comparando com todos os produtos (ADR-008 §4). Dono: Lote 3.
- ~~`#debito-tecnico` Lista admin de categorias faz uma contagem por item (cerca de 81 consultas); medir no Lote 4 (ADR-005)~~ — resolvido em 22/12/2026 (T-10): medidas 84 consultas, agora 4 ([ADR-011](../architecture/adrs/ADR-011-contagem-agrupada-de-produtos.md)).
- `#debito-tecnico` Erros de SQL no acesso podem gravar e-mail e hash da senha no log da API; avaliar `hide_parameters=True` no `create_engine` (`bootstrap.py`). Origem: auditoria da US-L4 (17/12/2026). Dono: Lote 4.
- ~~`#debito-tecnico` "Tentar novamente" do rodapé perde o foco e não anuncia carga nem resultado (WCAG 4.1.3)~~ — resolvido em 17/12/2026: região `role=status` própria anuncia início e resultado; o botão fica no lugar enquanto relê e, no sucesso, o foco vai ao grupo "Contatos da loja" em vez do `body`.
- ~~`#debito-tecnico` [Médio] `pedir` sem tempo limite; Alertas seguiam "normal" com consulta pendurada~~ — resolvido em 17/12/2026: `TEMPO_LIMITE_PEDIDO_MS` (30 s) em `api/cliente.ts` vira `indisponivel`/`tempo_esgotado` (incerto na escrita); `useAlertas` tem relógio próprio que reaplica `rebaixarSeVelho`.
- ~~`#debito-tecnico` [Médio] Lista admin mostrava itens de outro filtro ou já excluídos com ações ativas~~ — resolvido em 17/12/2026: itens mantidos durante a releitura ficam travados até a resposta; exclusão confirmada (204) tira o item na hora.
- ~~`#debito-tecnico` [Médio] Falha de rede na conferência automática de expiração derrubava o painel~~ — resolvido em 17/12/2026: só 401 leva ao login; falha passageira mantém o painel e repete a conferência (2 s, 4 s… até 60 s).
- `#debito-tecnico` [Baixo, plausível] Chave de estoque fica `disabled` com o foco durante o envio; numa recusa (409/422/403/503) o foco cai no `body` (WCAG 2.4.3). Usar `aria-disabled` com guarda ou devolver o foco. `ItemProdutoAdmin.tsx`. Dono: Lote 2A.
- `#debito-tecnico` [Baixo] Aviso de cadastro duplicado (B2) reaparece na edição ao recarregar ou navegar no histórico (`history.state` não é limpo em `TelaProdutoEditar.tsx`). Limpar com `navigate(..., { replace: true, state: null })`. Dono: Lote 2B.
- ~~`#debito-tecnico` [Baixo] 422 do backend repassa a mensagem do Pydantic em inglês para o campo (`backend/.../http/erros.py`). Traduzir por tipo de erro, sem mudar o formato `Erro`. Dono: dev backend do Lote 2B.~~ — resolvido em 20/12/2026 (T-05): `mensagens.py` traduz por tipo de erro e nunca repassa o texto do Pydantic.
- `#debito-tecnico` [Baixo] Com `501` (`nao_implementado`), gravação, lista, histórico e alertas dizem "Tente novamente"; só o upload explica a indisponibilidade. Opcional enquanto os stubs existirem. Dono: `product-design` + frontend.
- `#debito-tecnico` Acessibilidade: 20 achados não bloqueantes (11 médios, 9 baixos) da auditoria WCAG 2.2 AA de 18/12/2026, com severidade, local e recomendação em `docs/backlog/auditoria-acessibilidade-2026-12-18.md`. Pendente também: teste com leitor de tela (NVDA+Chrome, VoiceOver+Safari) e alto contraste do Windows. Dono: dev frontend + `product-design` (Lote 4).
- `#debito-tecnico` Desempenho (18/12/2026): RNF-05/06/07 cumpridos no laboratório só com o frontend (início no celular de 5,0 s para 2,8 s). Falta medir com o backend real e dados de campo; pendentes o CLS do catálogo (0,32 no computador) e do produto (0,18 no celular) e o cache de /banners e /marca no Caddy. Detalhes em `docs/backlog/desempenho-2026-12-18.md`; medir de novo com `node frontend/scripts/medir-desempenho.mjs`. Dono: dev frontend + `devops-sre` (Lote 4).
- `#debito-tecnico` Varredura OWASP ZAP (18/12/2026), **parcial**: pública concluída antes das correções; falta repetir `scripts/zap/varrer.sh publico` e `painel` na versão corrigida. Cabeçalhos dos erros do Caddy, cache de `/assets` e prévia de imagem corrigidos. Detalhes em `docs/backlog/varredura-zap-2026-12-18.md`. Dono: `appsec-security` (Lote 4).
- ~~`#debito-tecnico` [Médio] Uma `imagem_url` inválida no banco derruba busca e destaques com `503`; ignorar só o produto defeituoso e registrar no log. Fazer antes de endurecer `ImagemProduto.por_url`. Dono: dev backend do Lote 2B.~~ — resolvido em 20/12/2026 (T-05): o produto aparece sem foto e o log registra o id (ADR-008 §2.1).
- ~~`#debito-tecnico` [Baixo] `ImagemProduto.por_url` aceita endereço com usuário e senha, espaço, tab e alguns casos de barra invertida, que a tela recusa (RN-14). Dono: dev backend do Lote 2B.~~ — resolvido em 20/12/2026 (T-05): recusa credenciais, barra invertida e caracteres de controle. Espaço no caminho continua aceito, como na tela.
- `#debito-tecnico` [Baixo] Teste instável sob carga: `TelaAlertas.test.tsx`, "atualiza sozinha sem 'carregando'", compete com um intervalo de 40 ms (falhou em 3 de 7 rodadas com o Docker ligado). Controlar a terceira resposta em vez do relógio. Dono: dev frontend.
- `#debito-tecnico` [Baixo] Fila de imagens cheia responde 503 e a tela diz que o envio não está disponível, embora a causa passe em segundos. Orientar a tentar de novo. Origem: revisão da T-05. Dono: dev frontend.
- `#debito-tecnico` [Baixo] Nome de produto só com caracteres invisíveis (ex.: `U+200B`) é aceito e aparece vazio. Origem: revisão da T-05. Dono: dev backend.
- `#debito-tecnico` [Baixo] A foto de um produto excluído continua no volume e no endereço público. A limpeza das imagens sem uso do Lote 3 (ADR-008, seção 4) deve cobrir esse caso, conferindo se outro produto usa a mesma chave. Origem: auditoria de segurança da T-06. Dono: Lote 3.
- `#debito-tecnico` [Médio] API, worker e migração usam o mesmo usuário do banco, superusuário na imagem oficial do PostgreSQL: com a senha dá para desligar o trigger que protege o histórico (ADR-009, 2.3). Criar papéis sem superusuário: API com só `SELECT` e `INSERT` em `registros_auditoria`, worker com só `SELECT` e `DELETE`. Origem: auditoria de segurança da T-07. Dono: Lote 3.
- `#debito-tecnico` [Baixo] O trigger da migração 0004 não confere `ocorrido_em` no `INSERT`: um registro gravado com data antiga some antes de 14 dias. Recusar datas longe de `now()` junto com os papéis acima, ajustando os testes de integração que gravam datas passadas. Origem: auditoria de segurança da T-07. Dono: Lote 3.
- `#debito-tecnico` [Médio] A chave do bucket na VPS pode apagar todas as cópias (ADR-010, 2.6). Decisão do Kenzo antes da publicação. Origem: auditoria de segurança da T-08. Dono: Lote 3.
- `#debito-tecnico` [Baixo] O binário oficial do restic 0.20.0 tem 6 avisos HIGH/CRITICAL do Trivy, da biblioteca padrão do Go e do `golang.org/x/net`, corrigidos só em versões mais novas delas. Por isso o CI constrói a imagem de backup, mas não a barra no Trivy. Atualizar quando sair um restic novo (tag e digest em `deploy/backup/Dockerfile`), repetir o ensaio e ligar o Trivy. Origem: T-08, 22/12/2026. Dono: Lote 4.
- `#debito-tecnico` [Baixo] CVE-2026-137940 no Pillow 13.0.0, sem versão corrigida em 22/12/2026. A falha está no `ImageMath`, que o projeto não usa (o CI falha se passar a usar), então o `pip-audit` ignora só essa CVE. Atualizar o Pillow e tirar a exceção de `.github/workflows/ci.yml` quando sair a correção. Origem: T-09. Dono: Lote 4.
- `#debito-tecnico` [Baixo] Senhas do backup e do SMTP em variáveis de ambiente do contêiner aparecem em `docker inspect`. Avaliar `secrets:` do Compose. Origem: auditoria de segurança da T-08. Dono: Lote 4.
- `#debito-tecnico` [Baixo] `eventos_alerta` e `execucoes_backup` crescem sem limpeza (poucas linhas por dia). Incluir no expurgo se incomodar. Origem: revisão da T-08. Dono: Lote 4.
- `#debito-tecnico` [Baixo] A sonda confere só a página do painel, não o login: uma falha restrita a `/api/admin` não vira alerta. Origem: auditoria de testes da T-08. Dono: Lote 4.
- `#debito-tecnico` [Baixo] Testes que a auditoria da T-05 sugeriu e ficaram para depois: JPEG ou PNG cortado no meio dos dados, `MemoryError` virando 503, aviso no log com o id do produto de imagem inválida (`caplog`), 401 em `POST /api/admin/imagens`, ramos sem `imagem_url` de `CartaoDestaque` e `ItemProdutoAdmin`, caractere nulo em `NomeSubcategoria`. A integração com PostgreSQL não pode rodar em paralelo (a fixture refaz as migrações). Dono: `qa-sdet`.
