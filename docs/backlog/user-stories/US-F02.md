---
id: US-F02
title: "Cabeçalho, navegação e rotas diretas"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "1D"
regras: ["RN-09", "RN-24", "RN-26", "RN-41", "RN-46"]
requisitos: ["RF-CLI-02", "RF-NAV-01", "RNF-27", "RNF-29", "RNF-30", "RNF-31"]
tags: [navegacao, cabecalho, menu, acessibilidade, frontend]
ports: ["[[CategoriaRepositoryPort]]", "[[ObterDadosLojaPort]]"]
classes: ["[[Cabecalho]]", "[[MenuCategorias]]", "[[BuscaCabecalho]]", "[[estadoMenu]]", "[[filtrosCatalogo]]"]
tables: ["[[categorias]]", "[[subcategorias]]"]
tests: ["[[Cabecalho.test.tsx]]", "[[rotasDiretas.test.tsx]]", "[[estadoMenu.test.ts]]", "[[filtrosCatalogo.test.ts]]", "[[Layout.test.tsx]]", "[[home-navegacao.spec.ts]]", "[[fundacao.spec.ts]]"]
---

# US-F02 — Cabeçalho, navegação e rotas diretas

**Como** visitante, **quero** um cabeçalho com a logo, a busca, o contato e o menu "Todos" + categorias cadastradas (com subcategorias), usável por mouse, teclado e toque, **para** chegar ao catálogo filtrado de qualquer página, inclusive por link direto.

Decisões técnicas: [ADR-006](../../architecture/adrs/ADR-006-navegacao-e-home.md). O nome dos parâmetros no endereço é o mesmo do contrato (`GET /api/produtos`): `busca`, `categoria` (UUID) e `subcategoria` (UUID).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Categorias vêm do cadastro, nunca do código (RN-09, RN-24)
  Dado GET /api/categorias com "Cães" e "Gatos"
  Quando abro qualquer página
  Então o menu mostra "Todos", "Cães" e "Gatos", nessa ordem
  E se a API trouxer "Répteis", ele aparece sem mudança de código

Cenário: Clique na categoria sempre filtra
  Quando clico em "Cães"
  Então vou para /catalogo?categoria=<id de Cães>

Cenário: Subcategoria pelo menu
  Quando abro o menu de "Cães" e escolho "Ração"
  Então vou para /catalogo?categoria=<Cães>&subcategoria=<Ração> e o menu fecha

Cenário: Busca
  Quando busco "coleira"
  Então vou para /catalogo?busca=coleira
```

### Alternativo
```gherkin
Cenário: Filtros combinados (RN-26)
  Dado que estou em /catalogo?busca=coleira&categoria=<Cães>
  Quando clico em "Gatos"
  Então vou para /catalogo?busca=coleira&categoria=<Gatos> (subcategoria anterior é descartada)
  Quando clico em "Todos"
  Então vou para /catalogo?busca=coleira (Todos remove a categoria, RN-09)
  E buscar outro termo mantém a categoria e a subcategoria atuais

Cenário: Menu por mouse, teclado e toque
  Quando passo o ponteiro sobre "Cães" o menu abre e o fundo escurece suavemente
  E posso mover o ponteiro até as opções sem o menu fechar
  Quando aperto Enter, Espaço ou Seta para baixo no botão "Subcategorias de Cães"
  Então o menu abre e Seta para baixo/cima percorre as opções
  Quando toco no botão em tela de toque
  Então o menu abre

Cenário: Tela estreita
  Dado largura de 320 a 767 px
  Então as categorias ficam atrás do botão "Categorias", que abre a lista com as mesmas opções
```

### Exceção
```gherkin
Cenário: Fechar o menu
  Quando aperto Escape, clico fora ou escolho uma opção
  Então o menu fecha
  E com Escape o foco volta ao botão que abriu o menu

Cenário: Categorias indisponíveis
  Dado GET /api/categorias falha
  Então "Todos" continua levando ao catálogo e há um botão para tentar carregar as categorias de novo

Cenário: Parâmetro inválido no endereço
  Dado /catalogo?categoria=abc ou com uma categoria excluída
  Então nenhuma categoria aparece como atual e o filtro inválido é descartado ao navegar
```

### Caos
```gherkin
Cenário: Rota direta e recarga (RF-NAV-01)
  Quando abro diretamente "/", "/catalogo?busca=x&categoria=<id>", "/produto/<id>" ou "/dogmania-painel" e recarrego
  Então cada página abre e os filtros válidos do endereço são preservados

Cenário: Busca enorme ou com caracteres especiais
  Quando busco 300 caracteres com "&", "#" e "?"
  Então o endereço leva no máximo 100 caracteres (limite do contrato), codificados

Cenário: Nome de categoria com HTML
  Dado uma categoria chamada "<img src=x onerror=alert(1)>"
  Então o nome aparece como texto, sem executar nada
```

## Definition of Ready
- [x] Regras citadas existem (RN-09, RN-24, RN-26); ordem do menu = ordem da API ("na ordem do menu", contrato).
- [x] Contrato congelado: `GET /api/categorias` (`CategoriaPublica` com `subcategorias`), parâmetros `busca` (até 100), `categoria` e `subcategoria` (UUID). A troca `associada_a_id` → `ligadas_ids` (ADR-005) não afeta o menu, que só usa `id` e `nome`.
- [x] `appsec-security`: busca só vai para o endereço codificada por `URLSearchParams`; nomes renderizados como texto; link do WhatsApp com a mesma validação da US-F01.
- [x] `product-design`: padrão "disclosure navigation" da WAI-ARIA APG (não `role="menu"`), foco visível, alvos de 44 px, escurecimento com `--fundo-escurecido`, sem animação com movimento reduzido.

## Definition of Done
- [x] Testes escritos antes (vermelho) e agora verdes no Vitest
- [x] E2E `home-navegacao.spec.ts` executado pelo orquestrador: verde em 15/12/2026
- [x] Autorrevisão `code-reviewer` sem apontamento bloqueante aberto
- [x] Rastreabilidade atualizada
- [x] Laudo do `quality-auditor` (16/12/2026, abaixo); fechamento depois do CI do commit

## Laudo parcial (`quality-auditor`)

Ver a seção "Laudo parcial" em [US-F17](US-F17.md).

## Laudo (`quality-auditor`, 16/12/2026): aprovado (falta só o CI do commit)

| Verificação | Resultado |
| --- | --- |
| Critérios BDD × testes | Todos os 13 cenários com teste: menu do cadastro, clique filtra, subcategoria, busca, filtros combinados, mouse/teclado/toque, tela estreita, fechar, categorias indisponíveis, parâmetro inválido, nome com HTML: `Cabecalho.test.tsx`, `estadoMenu.test.ts`, `filtrosCatalogo.test.ts`; rota direta e recarga: `rotasDiretas.test.tsx` e `home-navegacao.spec.ts`; busca de 300 caracteres: `filtrosCatalogo.test.ts` (corte em 100 e codificação) |
| Regras | RN-09, RN-24, RN-26, RN-41 e RN-46 cobertas |
| Testes locais e E2E | Vitest 268/268, lint, typecheck e build limpos; E2E verde em 15/12/2026, com regressão `fundacao.spec.ts` e `acesso-admin.spec.ts` |
| ADR-006 | `status: proposto`; aprovar antes do commit (sem mudança de contrato) |
| Pendente | Nenhum teste SQL próprio; só a confirmação do CI do commit |

## Correções visuais (28/12/2026, pedido do Kenzo)

- A seta das subcategorias cobria o fim do nome da categoria durante a animação do bichinho. Agora ela abre espaço próprio à direita do nome. Teste: "mouse: a animação do bichinho deixa o nome da categoria inteiro", em `home-navegacao.spec.ts`; ele falha com o CSS anterior.
- A busca em foco destaca a caixa inteira, sem quadrado por dentro. O teste de foco visível (WCAG 2.4.7) aceita o destaque na caixa em volta só quando ela muda de aparência com o foco.
