---
id: US-L4-PRIV
title: "Política de privacidade"
epic: "[[backlog]]"
type: user-story
status: in_progress
priority: high
lote: "4"
regras: ["RN-01", "RN-31", "RN-34", "RN-35", "RN-44"]
requisitos: ["RNF-17", "RNF-18", "RNF-27", "RNF-29", "RF-NAV-01"]
tags: [privacidade, lgpd, rodape, publico]
ports: ["[[ObterDadosLojaPort]]"]
classes: ["[[PoliticaPrivacidade]]", "[[Rodape]]"]
tables: []
tests: ["[[PoliticaPrivacidade.test.tsx]]", "[[Rodape.test.tsx]]", "[[politica-privacidade.spec.ts]]"]
---

# US-L4 — Política de privacidade

**Como** visitante, **quero** saber quais dados o site trata e para quê, **para** decidir como usar o site e conhecer meus direitos.

A página e a navegação estão prontas. O texto é uma **versão preliminar**: a política só pode ser publicada depois que a loja resolver as pendências abaixo.

## Pendências para finalizar antes da publicação

Nenhum destes itens foi preenchido por suposição. A própria página avisa que é preliminar e lista os itens 1 a 7.

| # | Falta | Quem define | Por que falta |
| --- | --- | --- | --- |
| 1 | Razão social e CNPJ do responsável pelos dados | Loja | A RN-35 só traz nome fantasia e contatos |
| 2 | Canal para pedidos de titulares e quem responde | Loja | Responsável por privacidade em aberto (RNF, seção 8); os contatos da RN-35 são comerciais |
| 3 | Quem pode consultar os dados (logs, contas, conversas) | Loja | Exigido pela RNF-17; só a auditoria tem decisão (RN-38) |
| 4 | Base legal de cada uso | Loja com apoio jurídico | Não há decisão registrada |
| 5 | Prazos de guarda: logs da API (IP e termo buscado), sessões, pedidos de recuperação de senha, registro de alterações (14 dias na RN-38, ainda sem expurgo), conversas de atendimento | Loja e `devops-sre` | O sistema não apaga nenhum deles por prazo; o Compose não define rotação de log |
| 6 | Fornecedores de VPS, e-mail (SMTP) e cópia de segurança, e o país de cada um | Lote 3 | Escolha ainda não feita (ADR-001). Sem `DOGMANIA_SMTP_HOST` em produção, a recuperação de senha por e-mail não funciona |
| 7 | Data de início de validade e aprovação do texto | Loja com apoio jurídico | Depende dos itens 1 a 6 |
| 8 | Rever o texto quando entrarem a auditoria de produtos (hoje só categorias e subcategorias geram registro), o expurgo de 14 dias da auditoria (RN-38), as cópias de 30 dias (RN-42) e os alertas por e-mail (RN-40) | Lotes 2C e 3 | Ainda não implementados; por isso a página não os afirma |

Ao resolver os itens 1 a 7, incluir as respostas no texto e remover a seção "O que a loja ainda precisa definir" e o aviso de versão preliminar de `frontend/src/paginas/PoliticaPrivacidade.tsx`.

## Origem de cada afirmação do texto

| Afirmação | Onde está no sistema |
| --- | --- |
| Sem conta nem formulário de cliente, sem pedidos | RN-01, RN-34; rotas públicas só de leitura (`rotas/publico.py`) |
| Registros com IP, endereço consultado e termo buscado | Log de acesso padrão do Uvicorn (`backend/Dockerfile`, com `--proxy-headers`), que inclui `?busca=`; data e hora vêm do registro do Docker. Erros 5xx do Caddy podem incluir o navegador (comportamento padrão do Caddy, não testado aqui) |
| Mensagem do WhatsApp com nome, preço e categoria | `frontend/src/catalogo/whatsapp.ts` (RN-32) |
| Fotos de outros sites recebem IP e endereço do site | Imagem por URL HTTPS (RN-14); `img-src https:` e `Referrer-Policy` no `Caddyfile` |
| Páginas públicas sem cookie, publicidade ou análise de audiência | Nenhum script de terceiros; fontes servidas pelo próprio site; E2E confere cookies e armazenamento vazios |
| Cookie `dogmania_sessao` e 2 horas | `rotas/sessao.py`, RN-44, ADR-003 |
| Aviso entre abas no armazenamento local | `frontend/src/sincronizacao/canalCatalogo.ts` (só sem BroadcastChannel) |
| Dados das contas, sessões e recuperação (30 minutos) | `tabelas.py`, `use_cases/acesso.py`, ADR-003 |
| IP e e-mail para limitar repetições | `LimitadorTentativasPort` (ADR-003, 2.3) |
| Alterações em categorias e subcategorias | `use_cases/categorias.py`, tabela `registros_auditoria` |
| Dados da conta em registros de erro | `use_cases/acesso.py` registra o erro completo, e o SQLAlchemy inclui os parâmetros da consulta |

**Banner de cookies:** não incluído. O único cookie é o da sessão do painel, necessário para o acesso da equipe; as páginas públicas não gravam nenhum.

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Abrir pelo rodapé
  Dado que estou em qualquer página do site público
  Quando escolho "Política de privacidade" no rodapé
  Então a página abre em /politica-de-privacidade, no topo, com o foco no título
```

### Alternativo
```gherkin
Cenário: Acesso direto
  Quando abro ou recarrego /politica-de-privacidade
  Então vejo a política, sem que o foco saia do início da página
```

### Exceção
```gherkin
Cenário: Informação que depende da loja
  Então a página avisa que é preliminar e lista o que falta, sem dado inventado
```

### Caos
```gherkin
Cenário: Dados da loja carregando ou com falha
  Dado que GET /api/loja não respondeu ou falhou
  Então o link continua no rodapé e a política abre normalmente
```

## Definition of Ready
- [x] Regras e requisitos existem; nada inventado
- [x] Sem mudança de contrato nem de porta
- [x] Nenhuma entrada de dados nova

## Definition of Done
- [x] Testes escritos antes (vermelho) e agora verdes
- [x] Rastreabilidade atualizada
- [x] `code-reviewer` sem apontamentos bloqueantes
- [x] Laudo do `quality-auditor` (abaixo)
- [ ] Pendências 1 a 7 resolvidas e texto aprovado pela loja

## Laudo (`quality-auditor`, 17/12/2026): página e navegação aprovadas; texto pendente da loja

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | 4 testes da página e 2 do rodapé falhando antes da implementação |
| Critérios BDD × testes | Rodapé nos três estados: `Rodape.test.tsx`, `politica-privacidade.spec.ts`; navegação, acesso direto, foco e pendências: `PoliticaPrivacidade.test.tsx` e o E2E; teclado, 320 px, axe (WCAG 2.2 AA) e ausência de cookies: E2E |
| Revisão independente | Código, testes, segurança e acessibilidade, sem bloqueantes; sugestões sobre esta mudança aplicadas |
| Débitos anteriores encontrados | Dados da conta em log de erro de SQL e foco do "Tentar novamente" do rodapé, registrados no backlog |
| Não verificado | Acesso direto pelo Caddy (só no `vite preview`; o `try_files` cobre a rota) |
