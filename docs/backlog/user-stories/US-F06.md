---
id: US-F06
title: "WhatsApp, contatos e rodapé"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "1B"
regras: ["RN-31", "RN-32", "RN-33", "RN-34", "RN-35"]
requisitos: ["RF-CLI-07", "RF-CLI-08"]
tags: [contato, whatsapp, rodape, publico]
ports: ["[[ObterDadosLojaPort]]"]
classes: ["[[DadosLoja]]", "[[HorarioFuncionamento]]"]
tables: []
tests: ["[[test_loja.py]]", "[[test_api_fundacao.py]]", "[[contato.test.ts]]", "[[Rodape.test.tsx]]", "[[PaginaProduto.test.tsx]]", "[[catalogo.spec.ts]]"]
---

# US-F06 — WhatsApp, contatos e rodapé

**Como** visitante, **quero** iniciar uma conversa no WhatsApp já com o produto descrito e encontrar no rodapé os dados oficiais da loja, **para** consultar disponibilidade, entrega e pagamento com a loja, sabendo que o site não conclui a compra (RN-31, RN-34).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Contato a partir do cartão (RN-32)
  Dado o produto "Ração Golden" por "199.90"
  Quando toco em "Conversar no WhatsApp" no cartão
  Então abre https://wa.me/554499865542 com a mensagem
    "Olá! Tenho interesse no produto Ração Golden (R$ 199,90). Ele está disponível?"

Cenário: Contato a partir da página do produto (RN-32)
  Quando toco em "Conversar no WhatsApp" na página
  Então a mensagem tem nome, categoria e preço
  E pergunta sobre disponibilidade, entrega ou retirada e formas de pagamento

Cenário: Rodapé com dados oficiais (RN-35, RF-CLI-08)
  Quando abro qualquer página
  Então o rodapé mostra endereço, CEP, horários (segunda a sexta 08:30–19:00, sábado 08:30–13:00, domingo fechado), os dois telefones, WhatsApp e Instagram
  E os dados vêm de GET /api/loja (um único lugar, nada fixo na tela)

Cenário: Atalhos do rodapé
  Então o endereço abre a busca da loja no mapa
  E cada telefone abre a ligação (tel:)
  E WhatsApp e Instagram abrem os perfis oficiais em nova aba, com rel="noopener noreferrer"
```

### Alternativo
```gherkin
Cenário: Contato geral sem produto (RF-CLI-07)
  Então o rodapé oferece o WhatsApp sem exigir um produto

Cenário: Nome com acentos e símbolos
  Dado o produto "Ração & Petisco Cães 100%"
  Então a mensagem chega ao WhatsApp sem perder acentos nem símbolos (codificação de URL)
```

### Exceção
```gherkin
Cenário: Mensagem não afirma venda nem reserva (RN-31, RN-33, RN-34)
  Então nenhuma mensagem diz "comprei", "pedido", "reservado" ou "venda confirmada"; todas perguntam

Cenário: Produto indisponível não gera contato
  Dado um produto Sem estoque
  Então não há cartão nem página com o contato dele (a página mostra "Produto não encontrado")

Cenário: Dados da loja sem WhatsApp
  Quando os dados da loja não chegam
  Então os cartões e a página não mostram link de WhatsApp quebrado
```

### Caos
```gherkin
Cenário: GET /api/loja falha
  Então o rodapé informa que os contatos não puderam ser carregados, sem dados inventados nem fixos no código
  E o resto da página continua funcionando
```

## Definition of Ready
- [x] Dados oficiais da RN-35 (versão 2.1): o módulo `config/loja.py` ainda tinha os horários da versão 2.0; o lote os atualiza (segunda a sexta e domingo fechado)
- [x] `GET /api/loja` já está no contrato; o domingo fechado vai em `observacao_horarios`, sem mudar o esquema
- [x] `appsec-security`: links externos com `rel="noopener noreferrer"`; mensagem montada com `encodeURIComponent`; nenhum dado pessoal do visitante é enviado

## Definition of Done
- [x] Testes escritos antes (vermelho) e agora verdes; sem regressão local
- [x] Autorrevisão `code-reviewer` sem apontamentos bloqueantes
- [x] Rastreabilidade atualizada
- [x] E2E `catalogo.spec.ts` (rodapé e WhatsApp) verde em 15/12/2026
- [x] Laudo do `quality-auditor` (abaixo); fechamento depois do CI do commit

## Revisão independente (`code-reviewer`)
Aprovado com ressalvas, 15/12/2026, sem bloqueantes. Corrigidos antes do commit, cada um com teste primeiro:
- página enorme (`?pagina=200000000` ou `10**30`) não chega ao OFFSET: responde 200 com a lista vazia;
- `?busca=%00` e outros caracteres de controle saem do termo (antes: 503 no psycopg);
- falha e serviço fora do ar mostram a frase de disponibilidade, com nova tentativa e WhatsApp, no catálogo e no produto;
- `Cache-Control: no-store` em `/api/produtos*` e `/api/destaques` (RN-19);
- total e página no mesmo snapshot (`count(*) OVER ()`);
- falha registrada em nível `error` com rastro;
- escape do LIKE depois de normalizar, no SQL, e `EXPLAIN` confirmando o índice trigram (integração, CI);
- `OrdemCatalogo` em módulo neutro (`application/catalogo_tipos.py`);
- página além do fim volta à primeira também sem resultados.
Riscos aceitos e pendências: ADR-004, seção 4. Situação em 16/12/2026: E2E executado e verde (15/12/2026); integração com Postgres: CI verde em 16/12/2026 com PostgreSQL (run 49742870221) (ver laudo).

## Laudo parcial do Lote 1B (`quality-auditor`, 15/12/2026)

Vale para US-F04, US-F05 e US-F06. Parcial: falta a integração com Postgres e o E2E, que o orquestrador roda.

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | Backend: `test_casos_de_uso_catalogo.py` e `test_catalogo_sql.py` sem import (módulos inexistentes); 20 falhas (14 de `test_api_catalogo.py` por 501, 2 de horários, 4 do adaptador em memória). Frontend: 4 arquivos de teste sem os módulos. Rodada da ordenação: 3 falhas de contrato e 11 de tela antes da implementação |
| Testes do lote | Backend: 73 passaram, 12 pulados (integração sem Postgres). Frontend: 63 testes Vitest em 4 arquivos |
| Backend inteiro | 383 passaram, 47 pulados; cobertura total 91,22% (mínimo 85%); casos de uso do catálogo 95%, adaptador em memória 96%, rotas públicas 97%; o adaptador SQL fica em 81% sem Postgres (só o teste do SQL compilado e o de banco inacessível rodam localmente) |
| `ruff check`, `ruff format`, `mypy --strict` | Limpos |
| Contrato | Único acréscimo: parâmetro opcional `ordem` em `GET /api/produtos`, aprovado no ADR-004 (seção 3). `openapi-v0.json` e `esquema.d.ts` regerados do código, já com o `ligadas_ids` do ADR-005; `test_contrato_openapi.py` verde |
| Frontend inteiro | 254 de 254 passaram (21 arquivos), já com os Lotes 1C e 1D na árvore |
| Lint, typecheck e build do frontend | Limpos na árvore inteira (`tsc -b` + `vite build`, com saída fora do `dist`) |
| E2E | `e2e/catalogo.spec.ts` escrito; **não executado** (porta 4173 é do orquestrador) |
| Integração SQL | `tests/integration/test_catalogo_sql.py` escrito; **não executado** (sem Postgres local) |
| Autorrevisão (`code-reviewer`) | Sem bloqueantes. Corrigidos: `setState` em efeito no campo de busca (trocado por `key`), `+` no texto do WhatsApp (trocado por `encodeURIComponent`), aviso de imagem dentro do nome do link (`aria-hidden`) |
| Pendências | Integração SQL e E2E no CI |

## Laudo (`quality-auditor`, 16/12/2026): aprovado (falta só o CI do commit)

| Verificação | Resultado |
| --- | --- |
| Critérios BDD × testes | Mensagens do cartão e da página, codificação, "nunca afirma venda": `contato.test.ts`, `PaginaProduto.test.tsx`; rodapé com dados oficiais, mapa, `tel:`, nova aba com `noopener noreferrer`, Instagram de outro domínio e falha de `/api/loja`: `Rodape.test.tsx`; dados oficiais: `test_loja.py`, `test_api_fundacao.py`; ponta a ponta: `catalogo.spec.ts` |
| Regras | RN-31 a RN-35 cobertas; horários da RN-35 v2.1 conferidos em `test_horarios_oficiais_da_versao_2_1` e `test_dados_da_loja` |
| Testes locais (orquestrador, 15/12/2026) | Backend 417 passaram, 55 pulados (integração SQL sem Postgres), cobertura 91,46% (mínimo 85%); `ruff check`, `ruff format`, `mypy --strict` limpos; `test_contrato_openapi.py` verde. Frontend: Vitest 268/268, lint, typecheck e build limpos |
| E2E (Chrome local, 15/12/2026) | 111 passaram e 6 pulados (pulos condicionais: teclado e passagem de ponteiro em celular e tablet) em celular, tablet e computador, com axe WCAG A/AA; inclui `catalogo.spec.ts` e a regressão dos Lotes 0 e 1A. O orquestrador corrigiu 4 seletores ambíguos/condição de corrida só nas specs |
| Revisão independente (`code-reviewer`) | Aprovado com ressalvas, sem bloqueantes; ressalvas corrigidas com teste antes |
| Contrato | `ordem` em `GET /api/produtos` (ADR-004 §3, aprovado) e `ligadas_ids` (ADR-005, aprovado) presentes no `openapi-v0.json`; nenhum `associada_a_id` restante. O 503 das rotas públicas não é declarado no contrato, por decisão do ADR-004 §2.1 |
| Pendente | Nenhum teste SQL próprio; só a confirmação do CI do commit |
| Correção de rastreabilidade | Frontmatter citava `whatsapp.test.ts` e `CartaoProduto.test.tsx`, que não existem; trocados por `contato.test.ts` |
