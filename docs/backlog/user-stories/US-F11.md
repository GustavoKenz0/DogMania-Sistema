---
id: US-F11
title: "Disponibilidade: À venda e Sem estoque"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "2A"
regras: ["RN-17", "RN-18", "RN-19", "RN-20", "RN-21", "RN-37", "RN-38", "RN-39", "RN-44", "RN-45"]
requisitos: ["RF-ADM-11", "RF-COM-04"]
tags: [painel, produtos, estoque, disponibilidade]
ports: ["[[ProdutoRepositoryPort]]", "[[AuditoriaPort]]"]
classes: ["[[Produto]]", "[[Disponibilidade]]", "frontend: ItemProdutoAdmin, produtosAdminApi.alterarDisponibilidade, acoes"]
tables: ["[[produtos]]", "[[registros_auditoria]]"]
tests: ["[[acoes.test.ts]]", "[[ListaProdutosAdmin.test.tsx]]", "[[painel-produtos.spec.ts]]"]
---

# US-F11 — Disponibilidade: À venda e Sem estoque

**Como** administrador, **quero** marcar um produto como Sem estoque e depois voltá-lo a À venda, sem apagá-lo, **para** tirá-lo do site enquanto falta e reativá-lo quando chegar (RN-18 a RN-21, RF-ADM-11).

**Situação (20/12/2026): frontend e backend prontos (T-06).** `PUT /api/admin/produtos/{id}/disponibilidade` responde por `GerirProdutos.alterar_disponibilidade`, com auditoria na mesma transação.

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Marcar Sem estoque (RN-19)
  Dado "Ração Premium 15 kg" À venda na lista
  Quando clico em "Marcar sem estoque" de "Ração Premium 15 kg"
  Então a tela envia PUT .../disponibilidade com {"disponibilidade": "sem_estoque"} e o X-CSRF-Token
  E enquanto o servidor não confirma, o botão mostra "Salvando…" desabilitado e o estado exibido não muda
  E depois do 200 vejo "Ração Premium 15 kg agora está Sem estoque e não aparece no site." e a lista relida
  E as outras abas recebem o aviso "produtos" (RF-COM-04)

Cenário: Voltar a ficar À venda (RN-20)
  Dado um produto Sem estoque
  Quando clico em "Colocar à venda" do produto
  Então envio {"disponibilidade": "a_venda"} e, depois do 200, vejo "<nome> voltou a ficar À venda e aparece no site."
```

### Alternativo
```gherkin
Cenário: Sem estoque continua no painel (RN-19, RF-ADM-11)
  Depois de marcar Sem estoque
  Então o produto continua na lista "Todos" e em "Sem estoque", com o estado em texto

Cenário: Sem controle de quantidade (RN-21)
  Então a tela não mostra quantidade, reserva nem reposição; só o estado

Cenário: Repetir o mesmo estado (backend: fase seguinte)
  Quando outra conta já marcou o mesmo estado
  Então o servidor responde 200 com o produto e a lista mostra o estado confirmado
```

### Exceção
```gherkin
Cenário: Sessão perdida (RN-44)
  Quando a troca recebe 401
  Então o painel volta ao login e esconde os dados

Cenário: CSRF recusado (403)
  Então vejo "Não foi possível confirmar a sua sessão. Recarregue a página e tente de novo." e nada muda na tela

Cenário: Produto excluído por outra conta (404)
  Então vejo "Este produto não existe mais (outra pessoa pode tê-lo excluído). A lista foi atualizada." e a lista é relida

Cenário: Dados recusados (422) ou conflito (409)
  Então vejo a mensagem do servidor e o estado exibido continua o anterior

Cenário: Sem sessão, sem CSRF, id de outro tipo (backend: fase seguinte)
  Então 401 / 403 / 404 (anti-IDOR) e nada é gravado nem auditado
```

### Caos
```gherkin
Cenário: Serviço recusou antes de gravar (503)
  Então vejo "Não foi possível salvar agora. Nada foi alterado; tente de novo em instantes." e nenhum aviso entre abas

Cenário: Resultado incerto (rede caiu, 502/504 depois do envio)
  Então a tela não afirma sucesso: relê a lista e mostra "Não foi possível saber se a alteração foi salva. A lista foi atualizada: confira antes de repetir."

Cenário: Duplo clique
  Então só um PUT é enviado (botão desabilitado durante o envio)

Cenário: Auditoria na mesma transação (RN-38, RN-45) (backend: fase seguinte)
  Então cada troca confirmada gera um registro com conta e antes/depois; falha no commit não grava nada
```

## Definition of Ready
- [x] Regras RN-18 a RN-21, RN-37, RN-38 em `docs/regras-de-negocio.md`
- [x] Contrato congelado: `PUT /api/admin/produtos/{produto_id}/disponibilidade` com `DisponibilidadeEntrada` → 200 `ProdutoAdmin`; 401/403/404/422
- [x] `appsec-security`: escrita com `X-CSRF-Token` da sessão; id do caminho vem da lista do servidor (UUID), nunca de texto digitado; resultado só depois da confirmação; nada guardado no navegador
- [x] Sem confirmação extra: a troca não apaga nada e pode ser desfeita (diferente da exclusão, US-F12)

## Definition of Done
- [x] Testes de tela antes (vermelho confirmado) e agora verdes
- [x] Autorrevisão `code-reviewer` (WCAG AA)
- [x] E2E `painel-produtos.spec.ts` (API simulada)
- [x] Backend: caso de uso, auditoria, testes de contrato e SQL; site público sem o produto (T-06, laudo abaixo)
- [x] Laudo do `quality-auditor` (T-06)

## Laudo parcial do frontend (16/12/2026)

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | `produtosAdminApi.test.ts`, `acoes.test.ts` e `ListaProdutosAdmin.test.tsx` falharam (módulos ausentes) antes da implementação |
| Vitest | 64 testes do Lote 2A verdes (37 de tela, 10 de `acoes`, 17 de `produtosAdminApi`); `AreaAdmin.test.tsx` 19/19 (o simulador ganhou a lista vazia como resposta padrão de `GET /api/admin/produtos`, porque o painel agora lê a lista) |
| `npm run typecheck`, `npm run build` | Verdes |
| `npm run lint` | Limpo nos arquivos do 2A; os erros restantes são de arquivos do Lote 2B em andamento |
| E2E | `painel-produtos.spec.ts` 12/12 (celular, tablet e computador), com axe WCAG A/AA e a confirmação de exclusão aberta |
| Autorrevisão (`code-reviewer`) | Escritas só mostram resultado depois do servidor; resultado incerto relê; 401 derruba o painel; id do caminho validado como UUID; texto do servidor renderizado como texto; nomes acessíveis começam pelo texto visível (WCAG 2.5.3); estado em texto, não só cor (1.4.1); foco no título da confirmação, Esc cancela e devolve o foco; mensagens com `role=status`/`alert` |
| Pendente | Backend das rotas (501 hoje), testes de contrato e SQL, revisão independente e laudo do `quality-auditor` |

## Revisão independente (`code-reviewer`, 16/12/2026): reprovado por 2 bloqueantes, corrigidos

| Apontamento | Correção (teste antes) |
| --- | --- |
| **Bloqueante 1:** escritas concorrentes em produtos diferentes (a trava guardava um só id; uma troca fechava a confirmação de uma exclusão em envio e o erro se perdia) | Trava global: uma escrita por vez na lista; durante ela, as outras escritas, a busca, o filtro e a paginação ficam travados; a confirmação de exclusão em envio não fecha; o erro da exclusão vai para a mensagem da lista. Testes: troca A + troca B, exclusão pendente + troca em outro item, filtro durante a escrita |
| **Bloqueante 2:** WCAG 4.1.3, total encontrado não anunciado | "N produtos encontrados." num `role=status` estável, fora do `TelaComRecurso` |
| Releitura apagava a lista | Dados anteriores ficam com `aria-busy` e "Atualizando a lista…"; contagens continuam |
| Releitura dupla | O aviso emitido pela própria lista é ignorado; fica só o `recarregar()` (teste com o canal real) |
| Confirmação como `alertdialog` sem ser modal | Passou a `role="group"` com `aria-labelledby`, aberta dentro do item |
| Nome do botão durante o envio | "Salvando… <nome>" acompanha o texto visível |
| Link Editar sem checagem | Mesma checagem de UUID + `encodeURIComponent`; sem UUID, sem link |
| Foco roubado | O foco só vai à mensagem se estava na lista, na confirmação ou em lugar nenhum |
| Testes faltando | Respostas fora de ordem; exclusão com 409, 422, rede, 502, 504; foco na mensagem de sucesso e de 404; Esc ignorado durante o envio |

Resultados após a correção: Vitest `src/admin/produtos/lista` + `AreaAdmin.test.tsx` 105/105 (59 de tela, 10 de `acoes`, 17 de `produtosAdminApi`, 19 do `AreaAdmin`); `npm run lint` e `npm run typecheck` limpos; `painel-produtos.spec.ts` 12/12 com axe WCAG A/AA.

## Laudo do backend (T-06, 20/12/2026)

Decisão de implementação: repetir o mesmo estado devolve 200 com o produto e **não** grava. Nada mudou, então não há registro (RN-38 fala de mudanças) e `atualizado_em` fica igual. A transação termina sem commit e solta a trava.

| Critério | Evidência |
| --- | --- |
| Sem estoque sai do site logo após a confirmação; À venda volta (RN-19, RN-20) | `test_api_lista_estoque_exclusao.py::TestDisponibilidade::test_sem_estoque_sai_do_site_e_volta` (produto, busca e destaques); `test_troca_reflete_no_catalogo_publico` (PostgreSQL) |
| Continua no painel, em Todos e em Sem estoque (RN-19) | os mesmos testes |
| Repetir o mesmo estado: 200 com o produto, sem novo registro | `test_repetir_o_mesmo_estado_200_com_o_produto`, `test_repetir_o_mesmo_estado_nao_grava`, `test_outra_conta_repete_o_estado_e_vale_o_registro_da_primeira` |
| Registro com conta, ação `disponibilidade`, antes e depois (RN-38) | `test_sem_estoque_audita_e_some_do_site`; JSON conferido no PostgreSQL |
| Troca e registro na mesma transação | `test_auditoria_falha_desfaz_a_troca_e_a_exclusao` (PostgreSQL), `test_falha_ao_confirmar_nao_muda_nada`, `test_banco_fora_do_ar_503_sem_gravar` |
| Trocas simultâneas formam uma corrente (RN-45) | `test_trocas_simultaneas_formam_uma_corrente`: 8 threads, 3 rodadas, ordenado por relógio que avança |
| 401, 403 sem CSRF, 404 para id inexistente ou de categoria, 422 | `TestAcesso`, `test_inexistente_ou_id_de_outro_tipo_404`, `test_corpo_invalido_422`, `test_id_que_nao_e_uuid_422`; nada gravado nem auditado em cada um |

Comandos: `pytest --cov` com PostgreSQL 16 (`DOGMANIA_EXIGIR_BANCO=1`): 655 testes verdes, cobertura 98%; `ruff check`, `ruff format --check` e `mypy --strict` limpos. Contrato OpenAPI sem mudança (`test_contrato_openapi.py`).

Revisão independente: ver [US-F08](US-F08.md#revisão-independente-e-auditoria-de-dod-t-06-20122026).
