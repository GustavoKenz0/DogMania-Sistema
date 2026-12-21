---
id: US-F08
title: "Painel e lista administrativa de produtos"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "2A"
regras: ["RN-18", "RN-19", "RN-36", "RN-37", "RN-39", "RN-41", "RN-44"]
requisitos: ["RF-ADM-02", "RF-ADM-03", "RF-ADM-04", "RF-ADM-05", "RF-COM-04", "RNF-27"]
tags: [painel, produtos, busca, filtro]
ports: ["[[ConsultaProdutosAdminPort]]"]
classes: ["[[Produto]]", "frontend: ListaProdutosAdmin, ItemProdutoAdmin, produtosAdminApi, acoes"]
tables: ["[[produtos]]"]
tests: ["[[produtosAdminApi.test.ts]]", "[[acoes.test.ts]]", "[[ListaProdutosAdmin.test.tsx]]", "[[painel-produtos.spec.ts]]"]
---

# US-F08 — Painel e lista administrativa de produtos

**Como** administrador da Dogmania, **quero** abrir o painel e ver todos os produtos cadastrados, À venda e Sem estoque, com imagem, nome, categoria, preço e estado, buscar por nome ou categoria e filtrar por disponibilidade, **para** encontrar rápido o produto que preciso editar, tirar do site ou excluir (RN-36, RF-ADM-04, RF-ADM-05).

**Situação (20/12/2026): frontend e backend prontos (T-06).** `GET /api/admin/produtos` responde pelo `ListarProdutosAdmin` e pelo `ConsultaProdutosAdminSql`, no contrato congelado (`PaginaProdutosAdmin`). Os cenários marcados *(backend: fase seguinte)* estão cobertos no laudo do backend.

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Painel principal lista os produtos (RF-ADM-04)
  Dado uma sessão administrativa válida
  Quando abro /dogmania-painel
  Então vejo o cabeçalho da sessão (conta, Ver loja, Sair)
  E os atalhos "Novo produto", "Categorias e subcategorias", "Histórico" e "Alertas"
  E a lista com imagem, nome, categoria (› subcategoria), preço em reais e o estado "À venda" ou "Sem estoque" em texto
  E cada item tem "Editar" (link para /dogmania-painel/produtos/<id>/editar), a troca de estado e "Excluir"

Cenário: Contagens no filtro (RF-ADM-04)
  Quando a lista carrega
  Então o filtro mostra "Todos (n)", "À venda (n)" e "Sem estoque (n)" com os números de `contagem` do servidor

Cenário: Buscar por nome ou categoria (RN-36, RF-ADM-05)
  Quando digito "ração" e clico em "Buscar produtos"
  Então a tela pede GET /api/admin/produtos?busca=ração&pagina=1
  E o endereço guarda ?busca=ração, para voltar ao mesmo ponto depois de editar
  E nenhuma escrita é enviada (a busca não altera produtos)

Cenário: Filtrar por disponibilidade (RN-36)
  Quando escolho "Sem estoque"
  Então a tela pede disponibilidade=sem_estoque, volta à página 1 e mantém a busca
  E o botão escolhido fica marcado (aria-pressed)

Cenário: Paginação do contrato
  Dado total_paginas = 2
  Quando clico em "Próxima página"
  Então a tela pede pagina=2 com a mesma busca e o mesmo filtro e mostra "Página 2 de 2"
```

### Alternativo
```gherkin
Cenário: Nenhum produto cadastrado
  Dado contagem.todos = 0 e nenhuma busca
  Então vejo "Nenhum produto cadastrado ainda." e o link "Cadastrar o primeiro produto" (para /dogmania-painel/produtos/novo)

Cenário: Busca ou filtro sem resultado
  Dado uma busca sem itens
  Então vejo "Nenhum produto encontrado com esta busca e filtro." e o botão "Limpar busca e filtro"
  E as contagens continuam visíveis

Cenário: Endereço com parâmetro inválido
  Quando abro ?disponibilidade=xyz&pagina=abc
  Então a tela usa "todos" e a página 1, sem erro

Cenário: Página que deixou de existir
  Dado que estou na página 3 e os itens dela foram excluídos
  Então vejo "Esta página não tem mais produtos." com o link para a última página

Cenário: Volta do formulário de produto com aviso (integração com o Lote 2B)
  Dado que o formulário gravou e voltou a /dogmania-painel com { aviso } em location.state
  Então vejo o aviso na mensagem de resultado da lista (role=status), com o foco nele
  E o estado sai da entrada do histórico (navigate replace, state null), mantendo a busca do endereço; recarregar não repete o aviso

Cenário: Outra aba grava produto (RF-COM-04)
  Quando chega o aviso "produtos" do canal do catálogo
  Então a lista é relida do servidor
```

### Exceção
```gherkin
Cenário: Sessão perdida (RN-44)
  Quando a leitura da lista recebe 401
  Então o painel volta ao login com "Sua sessão expirou. Entre de novo." e esconde os dados

Cenário: Busca longa demais
  Então o campo aceita no máximo 100 caracteres (maxLength do contrato)

Cenário: Servidor recusa a consulta (422 ou outro erro)
  Então vejo "Não foi possível carregar. Tente novamente." com "Tentar novamente", nunca lista vazia

Cenário: Sem sessão ou conta inativa no servidor (RN-39) (backend: fase seguinte)
  Quando chamo GET /api/admin/produtos sem sessão
  Então recebo 401 e nenhum dado de produto
```

### Caos
```gherkin
Cenário: Serviço fora do ar (503, rede)
  Então vejo o estado "indisponível" com "Tentar novamente"; nada de dados inventados

Cenário: Resposta que não é JSON (proxy)
  Então vejo falha, nunca "nenhum produto"

Cenário: Respostas fora de ordem
  Quando troco o filtro antes de a primeira consulta responder
  Então só a resposta do filtro atual é mostrada (o pedido anterior é cancelado)

Cenário: Contagens com busca (decisão do tech-lead, 16/12/2026) (backend: fase seguinte)
  Então a contagem considera a busca e ignora o filtro de disponibilidade (as três abas somam o resultado da busca)
```

## Definition of Ready
- [x] Regras existem em `docs/regras-de-negocio.md` (RN-36, RN-37, RN-18, RN-19, RN-44); requisitos RF-ADM-04/05
- [x] Contrato congelado: `GET /api/admin/produtos` com `busca` (≤ 100), `disponibilidade` (`todos`/`a_venda`/`sem_estoque`), `pagina` (≥ 1), `tamanho` (padrão 24) → `PaginaProdutosAdmin` com `contagem`
- [x] `tech-lead`: só frontend neste ciclo; rotas das telas de produto fixadas pelo orquestrador (`/dogmania-painel/produtos/novo`, `/dogmania-painel/produtos/<id>/editar`, `/historico`, `/alertas`)
- [x] `appsec-security` (STRIDE, lado da tela): **S** — a lista só aparece dentro da área protegida e 401 derruba o painel; **T** — a leitura é GET sem efeito colateral; **I** — nenhum dado inventado ou guardado no navegador além dos filtros no endereço; texto do servidor renderizado como texto (sem HTML); **D** — busca limitada a 100 caracteres. Sem dado pessoal (LGPD não se aplica)
- [x] Decisão do `tech-lead` (16/12/2026): `contagem` considera a busca e ignora o filtro de disponibilidade. A tela mostra os números do servidor

## Definition of Done
- [x] Testes de tela escritos antes (vermelho confirmado) e agora verdes
- [x] Autorrevisão `code-reviewer` (com acessibilidade WCAG AA)
- [x] E2E `painel-produtos.spec.ts` com axe WCAG A/AA (API simulada)
- [x] Backend da rota com testes de contrato e integração SQL (T-06, laudo abaixo)
- [x] Revisão independente e laudo do `quality-auditor` (T-06)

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

| Critério | Evidência |
| --- | --- |
| Busca por nome **ou** categoria, sem caixa e sem acento (RN-36) | `test_lista_estoque_exclusao_sql.py::test_busca_por_nome_ou_categoria_sem_caixa_e_sem_acento`, `test_busca_nao_atravessa_nome_e_categoria` |
| Curingas do LIKE e `\x00` tratados como texto | `test_curingas_e_controle_sao_texto` (PostgreSQL) |
| Filtro, aba Em promoção (RN-13a) e combinações | `test_api_lista_estoque_exclusao.py::TestLista::test_busca_filtro_promocao_e_contagens`, `test_filtros_aba_e_contagens` |
| Contagem segue a busca e ignora filtro e aba (decisão do tech-lead, 16/12/2026) | os mesmos dois testes, com as quatro contagens |
| Paginação do contrato, página além do fim e página absurda | `test_paginacao`, `test_paginas_sem_repetir_nem_pular`, `test_pagina_alem_do_fim_e_enorme_informam_o_total` |
| Página, total e contagens no mesmo instante | REPEATABLE READ só de leitura em `consultas_admin.py`; `test_conexao_volta_ao_pool_sem_ficar_so_de_leitura` |
| Dublê em memória igual ao PostgreSQL | `test_igual_ao_adaptador_em_memoria` (5 filtros, datas repetidas) |
| A busca não escreve (RN-36) | `test_leitura_nao_altera_nada`, `test_nao_escreve` |
| Sem sessão ou conta desativada: 401 sem dados (RN-39) | `TestAcesso::test_sem_sessao_401_sem_dados`, `test_conta_desativada_401_e_nada_gravado` |
| Parâmetro inválido 422; limites aceitos | `test_parametro_invalido_422`, `test_limites_aceitos` |
| Banco fora do ar: 503, nunca lista vazia | `test_banco_fora_do_ar_503_e_nao_lista_vazia`, `test_banco_inacessivel_vira_servico_indisponivel` |
| `Cache-Control: no-store` | `test_sem_cache` |

Comandos: `pytest --cov` com PostgreSQL 16 (`DOGMANIA_EXIGIR_BANCO=1`): 655 testes verdes, cobertura 98%; `ruff check`, `ruff format --check` e `mypy --strict` limpos. Contrato OpenAPI sem mudança (`test_contrato_openapi.py`).

### Revisão independente e auditoria de DoD (T-06, 20/12/2026)

Três revisores em paralelo (`code-reviewer`, `security-auditor`, `test-engineer`). Nenhum bloqueante, crítico, alto ou médio. Ajustes feitos antes do commit:

| Apontamento | Correção |
| --- | --- |
| Busca na concatenação "nome categoria" aceitava termo que atravessa os dois ("kg cã") | Nome **ou** categoria nos dois adaptadores (RN-36), com teste no SQL e na memória |
| Lista sem limite de tempo no banco | `SET LOCAL statement_timeout = '5s'` na leitura; teste prova que a conexão volta ao pool sem o limite e sem "só leitura" |
| Ramo "categoria sumiu durante a lista" sem teste | Teste unitário: vira 503, nunca item sem categoria |
| Corrente de trocas simultâneas sem ordem verificável (relógio fixo) | Relógio que avança a cada leitura; o "antes" de cada registro é o "depois" do anterior, em 3 rodadas |
| Ordem troca × exclusão dependia das threads | Teste determinístico das duas ordens, além do concorrente |
| 401 sem verificar que nada mudou; conta desativada sem teste | 401 com o id semeado, sem gravação nem auditoria; conta desativada (RN-39) nas três rotas |
| Limites aceitos e filtros combinados só nos inválidos | `tamanho=60`, busca de 100, busca vazia e só espaços; `sem_estoque` + `promocao` + `todos` pelo HTTP |
| Formato do item comparado só consigo mesmo | Chaves do item conferidas com `ProdutoAdmin` do `openapi-v0.json` |
| Catálogo público no SQL só por `obter_a_venda` | Também busca e destaques depois de cada troca |
| Repetição só com a mesma conta | Outra conta repete o estado: 200, um registro, da primeira conta |
| Foto continua no volume depois da exclusão | Decisão mantida (ADR-008, seção 4: outro produto pode usar a chave); teste prova o comportamento; débito do Lote 3 no backlog |

Mutação conferida pelo `test-engineer`: sem a trava da linha (`with_for_update`), os testes de exclusões simultâneas e de troca × exclusão falham 3 de 3.

Pendente fora do código: a chave de idempotência some com o produto excluído (ADR-008, seção 4). Pergunta P-03 ao Kenzo no [quadro](../../coordenacao.md).
