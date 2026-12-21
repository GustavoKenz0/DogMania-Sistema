---
id: US-F09
title: "Cadastro e validação de produto"
epic: "[[backlog]]"
type: user-story
status: in_progress
priority: high
lote: "2B"
regras: ["RN-04", "RN-05", "RN-06", "RN-07", "RN-08", "RN-09", "RN-11", "RN-13", "RN-14", "RN-15", "RN-37", "RN-38", "RN-39", "RN-44"]
requisitos: ["RF-ADM-06", "RF-ADM-08", "RF-COM-04", "RNF-20", "RNF-21", "RNF-27", "RNF-29"]
tags: [produto, cadastro, painel, idempotencia]
ports: ["[[ProdutoRepositoryPort]]", "[[AuditoriaPort]]", "[[UnitOfWorkPort]]"]
classes: ["[[Produto]]", "[[DadosProduto]]", "[[NomeProduto]]", "[[Descricao]]", "[[Preco]]", "[[Selo]]", "[[ImagemProduto]]"]
tables: ["[[produtos]]"]
tests: ["[[validacao.test.ts]]", "[[TelaProduto.test.tsx]]", "[[produto-formulario.spec.ts]]", "[[test_valores.py]]"]
---

# US-F09 — Cadastro e validação de produto

**Como** administrador da Dogmania, **quero** cadastrar um produto pelo painel com nome, descrição, preço, categoria, subcategoria opcional, selo opcional, imagem e estado de venda, vendo cada problema no próprio campo, **para** publicar o produto no catálogo sem dados inválidos e sem criar o mesmo produto duas vezes (RN-04 a RN-08, RN-13 a RN-15, RNF-21).

**Situação (20/12/2026):** frontend e backend prontos (T-05, ADR-008). A tela segue o contrato congelado `docs/api/openapi-v0.json` (ADR-002) e foi testada com respostas simuladas.

Rota: `/dogmania-painel/produtos/novo`. Código: `frontend/src/admin/produtos/formulario/`.

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Cadastrar produto válido (RN-05, RN-15, RN-37)
  Dado uma sessão administrativa e as categorias de GET /api/admin/categorias
  Quando preencho "  Ração Premium  ", descrição, preço "1.234,50", categoria "Cães", subcategoria "Ração",
    selo "Oferta", imagem por endereço "https://cdn.exemplo.com/racao.jpg" e clico em "Cadastrar produto"
  Então a tela envia POST /api/admin/produtos com X-CSRF-Token e Idempotency-Key (UUID)
  E o corpo leva nome "Ração Premium", preco "1234.50", categoria_id, subcategoria_id, selo "Oferta",
    imagem {"tipo": "url", "url": ...} e disponibilidade "a_venda"
  E só depois do 201 a tela avisa as outras abas (avisarMudancaCatalogo("produtos"))
  E volta ao painel com o aviso "Produto "Ração Premium" cadastrado."

Cenário: Estado padrão À venda (RN-15)
  Quando não mudo a opção "Estado ao cadastrar"
  Então o corpo leva disponibilidade "a_venda"

Cenário: Servidor grava e audita (RN-38)
  Quando o POST é válido
  Então o produto é gravado com um registro de auditoria "criacao", com a conta, na mesma transação
```

### Alternativo
```gherkin
Cenário: Cadastrar já Sem estoque (RF-ADM-06)
  Quando escolho "Sem estoque" antes de salvar
  Então o corpo leva disponibilidade "sem_estoque"

Cenário: Sem subcategoria nem selo (RN-11, RN-13)
  Quando deixo subcategoria em "Sem subcategoria" e o selo vazio (ou só espaços)
  Então o corpo leva subcategoria_id null e selo null

Cenário: Trocar a categoria limpa a subcategoria (RN-11)
  Dado "Cães › Ração" escolhida
  Quando troco a categoria para "Gatos"
  Então a subcategoria volta para "Sem subcategoria" e só as opções de "Gatos" aparecem

Cenário: Preço em formato brasileiro ou com ponto decimal (RN-08)
  Quando informo "199,90", "R$ 1.234,56", "199.9" ou "500000"
  Então o corpo leva "199.90", "1234.56", "199.90" e "500000.00", sem arredondar

Cenário: A mesma tentativa reenviada usa a mesma chave (RNF-21)
  Dado que o primeiro envio teve resultado incerto (rede caiu ou 502/504)
  Quando clico de novo em "Cadastrar produto"
  Então o segundo POST leva a mesma Idempotency-Key do primeiro
  E o servidor devolve o mesmo produto, sem criar outro
```

### Exceção
```gherkin
Cenário: Campos obrigatórios e limites na tela (RN-05 a RN-08, RN-13)
  Quando envio nome vazio, com 1 caractere ou com mais de 150; descrição vazia ou com mais de 5.000;
    preço vazio, zero, negativo, com 3 casas, acima de R$ 500.000,00 ou com letras;
    sem categoria; selo com mais de 30; imagem vazia, http:, data:, javascript: ou acima de 2.048
  Então cada erro aparece no próprio campo (aria-invalid e aria-describedby), o foco vai ao primeiro
  E nenhum pedido é enviado

Cenário: Servidor recusa com 422 por campo
  Quando o servidor responde 422 com campos [{"campo": "preco", ...}, {"campo": "imagem.url", ...}]
  Então a mensagem aparece em "Preço" e em "Imagem", e os dados preenchidos continuam na tela

Cenário: Sessão perdida (RN-44)
  Quando o POST ou a leitura das categorias recebe 401
  Então o painel volta ao login com "Sua sessão expirou. Entre de novo."

Cenário: CSRF recusado (403) ou regra violada (409)
  Então a tela mostra a mensagem, conserva o formulário e não afirma sucesso

Cenário: Servidor valida igual à tela
  Quando o mesmo dado inválido chega direto à API
  Então recebo 422 com o campo, pelos mesmos Value Objects (test_valores.py)
  E POST sem Idempotency-Key recebe 422
```

### Caos
```gherkin
Cenário: Duplo clique (RNF-21)
  Quando clico duas vezes seguidas em "Cadastrar produto"
  Então sai um único POST e o botão fica "Cadastrando…" desabilitado até a resposta

Cenário: Resultado incerto (rede ou 502/504 depois do envio)
  Então a tela não afirma sucesso, conserva os dados e explica que reenviar não duplica o produto

Cenário: Serviço indisponível antes de gravar (503)
  Então a tela diz que nada foi gravado e conserva os dados

Cenário: Categorias não carregam
  Então a tela mostra "indisponível" com "Tentar novamente", nunca um formulário sem categorias

Cenário: Sair com alterações não salvas
  Quando clico em "Cancelar" ou "Voltar ao painel" depois de mudar algum campo
  Então a tela pergunta "Descartar as alterações?" e só sai se eu confirmar
  E fechar ou recarregar a aba pede a confirmação do navegador

Cenário: Concorrência de chaves
  Quando dois POST com a mesma Idempotency-Key chegam juntos
  Então só um produto existe e os dois recebem o mesmo produto
```

## Definition of Ready
- [x] Regras em `docs/regras-de-negocio.md` v2.1 (RN-04 a RN-08, RN-11, RN-13 a RN-15); limites técnicos no contrato (`ProdutoEntrada`: nome 150, descrição 5.000, preço `^\d{1,6}(\.\d{1,2})?$`, selo 30, URL 2.048) e em `backend/src/dogmania/domain/valores.py` (nome mínimo 2, texto aparado)
- [x] Contrato congelado (ADR-002): `POST /api/admin/produtos` com `Idempotency-Key` UUID obrigatório; nenhuma mudança de contrato neste lote de frontend
- [x] `tech-lead`: tela isolada em `admin/produtos/formulario/`; rota acrescentada no bloco autenticado de `AreaAdmin.tsx`; reaproveita `pedir`, `ErroApi.incerto`, `useSessaoAdmin`, `avisarMudancaCatalogo("produtos")` (tipo já existente)
- [x] `appsec-security` (STRIDE, tela): **S** — rota só no bloco autenticado, 401 → login; **T** — CSRF em toda escrita, a tela não confia na própria validação (o servidor decide); **R** — auditoria é do servidor; **I** — mensagens sem detalhe interno; **D** — duplo envio bloqueado e chave de idempotência; **E** — nenhum papel extra (RN-03). Sem dado pessoal (LGPD não se aplica)

## Definition of Done
- [x] Testes escritos antes (vermelho confirmado) e agora verdes (ver laudo parcial)
- [x] Autorrevisão `code-reviewer` + `appsec-security` + WCAG AA
- [x] Backend: `POST /api/admin/produtos`, com teste de contrato e integração SQL (ver laudo do backend)
- [ ] Revisão independente e laudo final do `quality-auditor`

## Laudo parcial (autorrevisão do frontend, 16/12/2026)

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | Os 5 arquivos de teste de `admin/produtos/formulario/` falharam antes da implementação (módulos e rotas inexistentes) |
| Vitest (pasta do formulário + `AreaAdmin.test.tsx`) | 6 arquivos, 155 testes verdes |
| `npm run lint`, `npm run typecheck` | Limpos |
| E2E `produto-formulario.spec.ts` | 21 verdes (7 cenários × celular, tablet e computador), axe WCAG 2.0/2.1 A/AA sem violações no cadastro e na edição; `npm run build` passou no servidor do E2E |
| `code-reviewer` | Sem bloqueantes. Validação pura isolada (`validacao.ts`, `estadoFormulario.ts`), tradução de erros única (`desfecho.ts`), sem `!` nem `any` |
| `appsec-security` | CSRF em toda escrita; `Idempotency-Key` UUID por tentativa; nenhuma mensagem interna exibida; o servidor continua sendo a fonte da verdade |
| WCAG AA | Rótulo visível em todo campo, erro ligado por `aria-describedby` e `aria-invalid`, foco no primeiro erro, mensagens gerais em `role="alert"`, alvos de 44 px |

**Pendências para o backend (fase seguinte):** guardar a chave de idempotência só quando o produto for criado (erro 422/409/403/5xx não fica preso à chave, para o reenvio corrigido com a mesma chave funcionar); a mesma chave devolve o mesmo produto (201) mesmo em pedidos simultâneos; auditoria "criacao" na mesma transação.

## Revisão independente (`code-reviewer`, 16/12/2026): reprovado por 3 bloqueantes, corrigidos (B3 pelo 2A)

- **B1** preço com zero à esquerda virava milhar ("0.500" → 500,00): o primeiro grupo de milhar agora começa de 1 a 9; "0.500", "0.001" e "000.001" são recusados (3 casas), e a ajuda do campo mostra o valor interpretado ("Será salvo como R$ 199.999,00").
- **B2** reenvio com dados alterados depois de resultado incerto: a mesma chave devolve o produto antigo. A tela compara o produto devolvido com o enviado (nome, preço, categoria, subcategoria, selo, imagem e disponibilidade) e, se divergir, abre a edição dele com "O produto já tinha sido cadastrado na tentativa anterior com outros dados; confira e salve.", sem anunciar sucesso.
- **B3** aviso de sucesso que o painel não mostrava: corrigido pelo agente 2A em `PainelAdmin.tsx`.
- Sugestões aplicadas: 422 em `disponibilidade` descreve o grupo e foca o primeiro rádio; o foco volta ao botão que abriu a confirmação de saída; realce de foco na mensagem; testes novos (chave reaproveitada depois de 422, chave nova ao remontar, foco depois de 422 sem mensagem geral).

## Laudo do backend (T-05, 20/12/2026)

| Critério | Evidência |
| --- | --- |
| Produto e auditoria na mesma transação | `test_produtos_sql.py::test_auditoria_falha_desfaz_o_produto` (PostgreSQL) |
| 8 envios simultâneos com a mesma chave, um produto e um registro | `test_envios_simultaneos_com_a_mesma_chave`; sem o `ON CONFLICT` o teste falha |
| Erro não prende a chave | `test_erro_nao_prende_a_chave`, `test_chave_continua_livre_depois_de_422` |
| Mesmas regras da tela, todos os campos de uma vez | `test_informa_todos_os_campos_invalidos_de_uma_vez`, `test_valores.py` |
| Cadastrar já Sem estoque, fora do site | `test_cadastra_ja_sem_estoque` |
| 422 em português por campo | `test_api_produtos_admin.py::TestMensagens422` |
