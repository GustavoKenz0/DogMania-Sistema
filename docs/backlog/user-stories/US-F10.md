---
id: US-F10
title: "Edição de produto"
epic: "[[backlog]]"
type: user-story
status: in_progress
priority: high
lote: "2B"
regras: ["RN-05", "RN-11", "RN-16", "RN-37", "RN-38", "RN-39", "RN-44", "RN-45"]
requisitos: ["RF-ADM-07", "RF-ADM-08", "RF-COM-04", "RNF-20"]
tags: [produto, edicao, painel, subcategoria-legada]
ports: ["[[ProdutoRepositoryPort]]", "[[AuditoriaPort]]", "[[UnitOfWorkPort]]"]
classes: ["[[Produto]]", "[[DadosProduto]]"]
tables: ["[[produtos]]"]
tests: ["[[estadoFormulario.test.ts]]", "[[TelaProduto.test.tsx]]", "[[produto-formulario.spec.ts]]"]
---

# US-F10 — Edição de produto

**Como** administrador da Dogmania, **quero** abrir um produto com os dados atuais, alterá-los e salvar, **para** corrigir o catálogo sem perder informações que não mexi, inclusive uma subcategoria antiga que não existe mais nas opções (RN-11, RN-16).

**Situação (20/12/2026):** frontend e backend prontos (T-05, ADR-008). Testada com respostas simuladas no formato do contrato congelado.

Rota: `/dogmania-painel/produtos/:id/editar`. Código: `frontend/src/admin/produtos/formulario/`.

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Abrir com os dados atuais (RF-ADM-07)
  Quando abro /dogmania-painel/produtos/{id}/editar
  Então a tela lê GET /api/admin/produtos/{id} e GET /api/admin/categorias
  E mostra nome, descrição, preço "199,90", categoria, subcategoria, selo e a prévia da imagem atual

Cenário: Salvar alterações (RN-16, RN-37)
  Quando mudo o preço para "149,90" e clico em "Salvar alterações"
  Então a tela envia PUT /api/admin/produtos/{id} com X-CSRF-Token e o produto inteiro (ProdutoEntrada)
  E só depois do 200 avisa as outras abas e volta ao painel com "Alterações em "..." salvas."
```

### Alternativo
```gherkin
Cenário: Subcategoria legada é preservada (RN-11)
  Dado um produto com subcategoria null e subcategoria_legada "Rações Antigas"
  Quando abro a edição
  Então a tela mostra "Subcategoria antiga: Rações Antigas" e explica que ela fica mantida
  E ao salvar sem escolher outra, o corpo leva subcategoria_id null, que o servidor trata como "manter a antiga"

Cenário: Trocar a subcategoria legada (RN-11)
  Quando escolho "Cães › Ração"
  Então a tela avisa que a antiga será substituída e o corpo leva o subcategoria_id escolhido

Cenário: Campos que não mexi não se perdem (omissão não apaga)
  Dado um produto Sem estoque, com selo e imagem enviada por arquivo (tipo "arquivo", chave)
  Quando mudo só o nome e salvo
  Então o corpo leva disponibilidade "sem_estoque", o mesmo selo e imagem {"tipo": "arquivo", "chave": ...}

Cenário: Cancelar descarta só o que não foi salvo (RN-16)
  Quando altero e clico em "Cancelar" e confirmo "Descartar e sair"
  Então volto ao painel sem nenhum PUT

Cenário: Última gravação vale (RN-45)
  Quando duas contas salvam o mesmo produto
  Então vale a última confirmada e cada gravação tem o seu registro de auditoria com antes e depois
```

### Exceção
```gherkin
Cenário: Produto não encontrado
  Quando o GET responde 404, ou o id do endereço não é um UUID
  Então a tela mostra "Produto não encontrado" com o link "Voltar ao painel", sem formulário

Cenário: Validação igual ao cadastro (RF-ADM-08)
  Quando apago o nome ou ponho preço "0"
  Então o erro aparece no campo e nenhum PUT é enviado; 422 do servidor aparece no campo certo

Cenário: Sessão perdida (RN-44)
  Quando o GET ou o PUT recebe 401
  Então o painel volta ao login

Cenário: Produto excluído enquanto eu editava
  Quando o PUT responde 404
  Então a tela diz que o produto não existe mais, com "Voltar ao painel", e não afirma que salvou
```

### Caos
```gherkin
Cenário: Falha ao salvar não parece sucesso (RN-16, RNF-20)
  Quando o PUT falha (503) ou o resultado é incerto (rede, 502/504)
  Então a tela conserva o que digitei, não avisa as outras abas e explica se pode reenviar
  E reenviar o PUT com os mesmos dados não duplica nada (PUT substitui)

Cenário: Leitura falha
  Quando o GET do produto ou das categorias falha
  Então a tela mostra "indisponível" com "Tentar novamente", nunca um formulário vazio

Cenário: Duplo clique em salvar
  Então sai um único PUT e o botão fica "Salvando…" desabilitado

Cenário: Transação falha no servidor
  Então nem o produto nem a auditoria mudam
```

## Definition of Ready
- [x] Regras: RN-11 (legada preservada até o admin alterar ou remover), RN-16, RN-45
- [x] Contrato congelado: `ProdutoAdmin` traz `subcategoria` e `subcategoria_legada`; `ProdutoEntrada` só aceita `subcategoria_id`. **Lacuna registrada:** o contrato não tem como pedir "remover a subcategoria antiga sem escolher outra" (`additionalProperties: false`). A tela preserva (envia `subcategoria_id` null) e permite substituir; a remoção explícita precisa de ADR do `tech-lead` antes de existir
- [x] `appsec-security`: id do endereço validado como UUID antes de qualquer pedido; anti-IDOR é do servidor (404); CSRF no PUT; 401 → login
- [x] `tech-lead`: a tela envia sempre o produto inteiro (inclusive `disponibilidade` e `selo` atuais), porque `disponibilidade` tem padrão `a_venda` no contrato e omitir reativaria o produto

## Definition of Done
- [x] Testes escritos antes (vermelho confirmado) e agora verdes
- [x] Autorrevisão `code-reviewer` + `appsec-security` + WCAG AA
- [x] Backend: `GET`/`PUT /api/admin/produtos/{id}`, preservando `subcategoria_legada` quando `subcategoria_id` vier null
- [ ] Revisão independente e laudo final do `quality-auditor`

## Laudo parcial (autorrevisão do frontend, 16/12/2026)

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | Testes de edição em `TelaProduto.test.tsx` e `estadoFormulario.test.ts` falharam antes da implementação |
| Vitest, lint, typecheck | Verdes (ver US-F09) |
| E2E `produto-formulario.spec.ts` | Edição com subcategoria legada e 404 verdes nos 3 aparelhos, axe sem violações |
| Limitação conhecida | Sair pelo botão Voltar do navegador não pede confirmação: o app usa `BrowserRouter`, e o bloqueio de navegação do React Router (`useBlocker`) exige o roteador de dados. Cancelar, "Voltar ao painel", fechar e recarregar a aba pedem confirmação |

**Pendências para o backend (fase seguinte):** `PUT` com `subcategoria_id` null preserva `subcategoria_legada`; com um id, grava a nova e limpa a legada; anti-IDOR (404); auditoria com antes e depois (RN-45). **Para o `tech-lead`:** ADR para permitir remover a subcategoria legada sem escolher outra (o contrato não expressa isso hoje).

## Revisão independente (`code-reviewer`, 16/12/2026): reprovado por 3 bloqueantes, corrigidos (B3 pelo 2A)

- **B1** preço com zero à esquerda virava milhar ("0.500" → 500,00): o primeiro grupo de milhar agora começa de 1 a 9; "0.500", "0.001" e "000.001" são recusados (3 casas), e a ajuda do campo mostra o valor interpretado ("Será salvo como R$ 199.999,00").
- **B2** reenvio com dados alterados depois de resultado incerto: a mesma chave devolve o produto antigo. A tela compara o produto devolvido com o enviado (nome, preço, categoria, subcategoria, selo, imagem e disponibilidade) e, se divergir, abre a edição dele com "O produto já tinha sido cadastrado na tentativa anterior com outros dados; confira e salve.", sem anunciar sucesso.
- **B3** aviso de sucesso que o painel não mostrava: corrigido pelo agente 2A em `PainelAdmin.tsx`.
- ADR-007 (decisão do `tech-lead`): trocar a categoria tira "Manter a antiga" e avisa que a subcategoria antiga deixa de valer (o backend limpará a legada quando a categoria mudar); subcategoria atual fora das opções da categoria carregada é tratada como antiga; 404 das categorias não vira "Produto não encontrado".

## Laudo do backend (T-05, 20/12/2026)

| Critério | Evidência |
| --- | --- |
| Subcategoria antiga mantida, trocada ou limpa com a categoria | `test_casos_de_uso_produtos.py::TestEditar`, `test_legada_preservada_no_banco` |
| Última gravação vale, com antes e depois corretos | `test_edicoes_simultaneas_formam_uma_corrente` (8 edições); sem a trava o teste falha |
| Falha não muda produto nem auditoria | `test_falha_ao_confirmar_nao_muda_nada`, `test_auditoria_falha_desfaz_o_produto` |
| Foto já guardada não impede a edição com o volume fora do ar | `test_foto_ja_guardada_nao_depende_do_arquivo` |
| PUT substitui o produto inteiro | `test_put_substitui_o_produto_inteiro`, `test_edicao_grava_todos_os_campos` |
| 404 para id inexistente | `test_api_produtos_admin.py::test_inexistente` |

Continua pendente: remover a subcategoria antiga sem escolher outra (precisa de ADR).
