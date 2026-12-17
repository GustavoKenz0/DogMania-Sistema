---
id: US-F12
title: "Exclusão definitiva de produto"
epic: "[[backlog]]"
type: user-story
status: in-progress
priority: high
lote: "2A"
regras: ["RN-17", "RN-19", "RN-37", "RN-38", "RN-39", "RN-44"]
requisitos: ["RF-ADM-12", "RF-COM-04"]
tags: [painel, produtos, exclusao]
ports: ["[[ProdutoRepositoryPort]]", "[[AuditoriaPort]]"]
classes: ["[[Produto]]", "frontend: ConfirmarExclusaoProduto, produtosAdminApi.excluirProduto, acoes"]
tables: ["[[produtos]]", "[[registros_auditoria]]"]
tests: ["[[acoes.test.ts]]", "[[ListaProdutosAdmin.test.tsx]]", "[[painel-produtos.spec.ts]]"]
---

# US-F12 — Exclusão definitiva de produto

**Como** administrador, **quero** excluir um produto para sempre, depois de uma confirmação que mostre exatamente qual produto é, **para** limpar o cadastro sem risco de apagar o item errado (RN-17, RF-ADM-12).

**Situação (16/12/2026): frontend pronto; backend pendente.** `DELETE /api/admin/produtos/{id}` ainda responde 501; a tela segue o contrato congelado com respostas simuladas.

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Confirmação identifica o produto (RN-17)
  Quando clico em "Excluir Ração Premium 15 kg"
  Então abre, dentro do item, a confirmação "Excluir o produto Ração Premium 15 kg" (`role="group"`, não modal) com categoria, preço e estado
  E o aviso "A exclusão é definitiva: não há lixeira nem restauração."
  E a lembrança de que "Marcar sem estoque" tira do site sem apagar
  E o foco vai para o título da confirmação

Cenário: Confirmar exclui depois do servidor (RN-17, RN-37)
  Quando clico em "Excluir definitivamente"
  Então a tela envia DELETE /api/admin/produtos/<id> com o X-CSRF-Token
  E enquanto espera, o botão mostra "Excluindo…" desabilitado e o produto continua na lista
  E depois do 204 vejo "Produto Ração Premium 15 kg excluído definitivamente." e a lista relida sem ele
  E as outras abas recebem o aviso "produtos"
```

### Alternativo
```gherkin
Cenário: Cancelar mantém o produto (RN-17)
  Quando clico em "Cancelar" ou aperto Esc
  Então nada é enviado, a confirmação fecha e o foco volta ao botão "Excluir" do produto

Cenário: Uma confirmação por vez
  Quando abro a exclusão de outro produto
  Então a confirmação anterior fecha
```

### Exceção
```gherkin
Cenário: Sessão perdida (RN-44)
  Quando o DELETE recebe 401
  Então o painel volta ao login e esconde os dados

Cenário: Já excluído por outra conta (404)
  Então vejo "Este produto não existe mais (outra pessoa pode tê-lo excluído). A lista foi atualizada."

Cenário: CSRF recusado (403) ou erro do servidor
  Então a confirmação fecha, a mensagem aparece na lista e o produto não some

Cenário: Sem sessão, sem CSRF, id inexistente (backend: fase seguinte)
  Então 401 / 403 / 404 e nada é apagado nem auditado
```

### Caos
```gherkin
Cenário: Serviço recusou antes de apagar (503)
  Então vejo "Não foi possível excluir agora. Nada foi alterado; tente de novo em instantes." na mensagem da lista

Cenário: Resultado incerto (rede, 502/504)
  Então a tela não diz que excluiu: fecha a confirmação, relê a lista e pede para conferir antes de repetir

Cenário: Duplo clique em confirmar
  Então só um DELETE é enviado

Cenário: Exclusão e auditoria na mesma transação (RN-38) (backend: fase seguinte)
  Então o registro guarda conta e os valores antes; o endereço público passa a "produto não encontrado"
```

## Definition of Ready
- [x] RN-17 (definitiva, confirmação que identifica, cancelar mantém), RN-37, RN-38
- [x] Contrato congelado: `DELETE /api/admin/produtos/{produto_id}` → 204; 401/403/404/422
- [x] `appsec-security`: escrita com `X-CSRF-Token`; id vem da lista do servidor; confirmação explícita contra exclusão acidental; resultado incerto nunca vira "excluído"
- [x] Imagem do produto: o contrato não diz se o arquivo enviado é apagado junto; isso é do backend (fase seguinte, com o Lote 2B)

## Definition of Done
- [x] Testes de tela antes (vermelho confirmado) e agora verdes
- [x] Autorrevisão `code-reviewer` (WCAG AA: grupo rotulado, foco, Esc)
- [x] E2E `painel-produtos.spec.ts` (API simulada)
- [ ] Backend (fase seguinte): caso de uso, auditoria, testes de contrato e SQL
- [ ] Laudo do `quality-auditor`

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
