---
id: US-F01
title: "Home, identidade e banners"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "1D"
regras: ["RN-22", "RN-30", "RN-41", "RN-46", "RN-47"]
requisitos: ["RF-CLI-01", "RNF-27", "RNF-28", "RNF-29", "RNF-30", "RNF-31"]
tags: [home, carrossel, acessibilidade, frontend]
ports: ["[[CatalogoPublicoPort]]", "[[ObterDadosLojaPort]]"]
classes: ["[[PaginaInicial]]", "[[Carrossel]]", "[[useCarrossel]]", "[[escolherDestaques]]", "[[linksDaLoja]]"]
tables: ["[[produtos]]"]
tests: ["[[PaginaInicial.test.tsx]]", "[[Carrossel.test.tsx]]", "[[useCarrossel.test.tsx]]", "[[destaques.test.ts]]", "[[linksDaLoja.test.ts]]", "[[home-navegacao.spec.ts]]"]
---

# US-F01 — Home, identidade e banners

**Como** visitante da Dogmania (celular ou tablet primeiro, RN-41), **quero** abrir a página inicial e ver a marca, banners, os produtos que acabaram de chegar e atalhos para o catálogo, o WhatsApp e o mapa, **para** começar a explorar a loja ou falar com ela sem esforço.

Decisões técnicas que as regras não fixam: [ADR-006](../../architecture/adrs/ADR-006-navegacao-e-home.md).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Home com marca, banners, destaques e atalhos
  Dado GET /api/destaques com 4 produtos À venda e GET /api/loja com os dados oficiais
  Quando abro "/"
  Então vejo a logo oficial (RN-46) e o título "Dogmania Pet Shop"
  E vejo o carrossel com 3 banners próprios, cada um com descrição em texto (RN-46)
  E vejo a seção "Novidades da loja" com os 4 produtos na ordem recebida, com nome, imagem, categoria e preço em reais
  E nenhum texto chama os destaques de "mais vendidos" (RN-30)
  E os atalhos levam a "/catalogo", ao link do WhatsApp da loja e ao mapa com o endereço da loja

Cenário: Carrossel avança sozinho a cada 6 s (RN-47)
  Dado o banner 1 visível e sem interação
  Quando passam 6 segundos
  Então o banner 2 fica visível
  E depois do último banner volta ao primeiro
```

### Alternativo
```gherkin
Cenário: Interação pausa e depois retoma (RN-47)
  Quando passo o ponteiro, toco, foco com o teclado ou uso setas/indicadores no carrossel
  Então o avanço automático pausa enquanto durar a interação
  E quando o ponteiro sai, o toque termina ou o foco sai do carrossel o avanço retoma

Cenário: Controles por teclado e indicadores
  Quando, com o foco no carrossel, aperto Seta para a direita ou Seta para a esquerda
  Então vejo o banner seguinte ou o anterior
  E o indicador do banner visível fica marcado como atual

Cenário: Pausar de vez (RNF-30, WCAG 2.2.2)
  Quando aciono "Pausar banners"
  Então o carrossel não avança mais até eu acionar "Retomar banners"
  E o botão só aparece na tela quando recebe o foco do teclado (decisão do Kenzo, 28/12/2026)

Cenário: Cartão, setas e animais sem sobreposição (28/12/2026)
  Quando vejo cada um dos 3 banners, no celular, no tablet e no computador
  Então as setas e os indicadores não encostam no cartão de informações
  E os 3 cartões têm o mesmo tamanho
  E, em tela larga, o animal da foto aparece ao lado do cartão

Cenário: Menos movimento (RNF-30)
  Dado o sistema com "reduzir movimento"
  Quando abro "/"
  Então o carrossel não avança sozinho e os controles manuais continuam funcionando

Cenário: 0, 1 ou mais de 4 destaques
  Dado a API com 0 itens, a página mostra o estado vazio com link para o catálogo
  Dado a API com 1 item, a página mostra só esse item
  Dado a API com 5 itens (ou um item repetido), a página mostra no máximo 4, sem repetir
```

### Exceção
```gherkin
Cenário: Falha ao carregar destaques
  Dado GET /api/destaques responde 500
  Quando abro "/"
  Então vejo um aviso de falha (não "nenhum produto") com "Tentar novamente" e contato pelo WhatsApp
  Quando aciono "Tentar novamente" e a API responde 200
  Então vejo os destaques

Cenário: Serviço fora do ar
  Dado GET /api/destaques responde 503
  Então vejo o estado "fora do ar", diferente de falha comum, com nova tentativa

Cenário: Dados da loja indisponíveis
  Dado GET /api/loja falha
  Então o atalho do catálogo continua disponível e os atalhos de WhatsApp e mapa não aparecem quebrados
```

### Caos
```gherkin
Cenário: Link externo adulterado na resposta
  Dado GET /api/loja com link_whatsapp "javascript:alert(1)"
  Então o atalho usa https://wa.me/<whatsapp> montado dos dígitos, nunca o valor recebido

Cenário: Item indisponível não aparece (integração com o 1B)
  Dado um produto Sem estoque
  Então ele não vem em GET /api/destaques (CatalogoPublicoPort, testes do Lote 1B) e a home não o mostra

Cenário: Tela estreita (320 px) e ampliação de texto
  Então banners, destaques e atalhos cabem sem rolagem horizontal (RNF-31)
```

## Definition of Ready
- [x] Regras citadas existem em `docs/regras-de-negocio.md` (RN-22, RN-30, RN-46, RN-47); nada inventado. O texto dos banners e o nome da seção ("Novidades da loja") são de interface, sem regra nova.
- [x] Contrato congelado: `GET /api/destaques` (lista de `ProdutoResumo`) e `GET /api/loja` (`DadosLoja`). Não há link de mapa no contrato: o atalho é montado do endereço (ADR-006), sem mudar o contrato.
- [x] `appsec-security`: links externos só `https:` de domínios esperados, com `rel="noopener noreferrer"`; nada de HTML vindo da API; CSP do Caddy (`style-src 'self'`) respeitada (sem `style` inline, SVG inline sem script).
- [x] `tech-lead`: frontend apenas; ilustração própria em SVG (RN-46), logo copiada para `frontend/public/marca/`.

## Definition of Done
- [x] Testes escritos antes (vermelho) e agora verdes no Vitest
- [x] E2E `home-navegacao.spec.ts` executado pelo orquestrador (celular, tablet, computador, axe): verde em 15/12/2026
- [x] Autorrevisão `code-reviewer` sem apontamento bloqueante aberto
- [x] Rastreabilidade atualizada
- [x] Laudo do `quality-auditor` (16/12/2026, abaixo)
- [x] Integração "item indisponível não aparece" no banco (`test_catalogo_sql.py::test_destaques_quatro_mais_recentes`): CI verde em 16/12/2026 com PostgreSQL (run 49742870221)

## Laudo parcial (`quality-auditor`)

Ver a seção "Laudo parcial" em [US-F17](US-F17.md), que cobre o Lote 1D inteiro.

## Laudo (`quality-auditor`, 16/12/2026): aprovado com pendência de CI

| Verificação | Resultado |
| --- | --- |
| Critérios BDD × testes | Todos os 13 cenários com teste: carrossel (6 s, pausa e retomada, teclado, indicadores, Pausar/Retomar, menos movimento, foco B1): `useCarrossel.test.tsx`, `Carrossel.test.tsx`; home (marca, banners, destaques 0/1/4+, "mais vendidos", atalhos, falha, 503, loja indisponível, WhatsApp adulterado): `PaginaInicial.test.tsx`, `destaques.test.ts`, `linksDaLoja.test.ts`; 320 px, menos movimento e axe: `home-navegacao.spec.ts` |
| Regras | RN-22/RN-30 (destaques À venda mais recentes: `test_casos_de_uso_catalogo.py::TestDestaques`, `test_api_catalogo.py::TestDestaques`), RN-41 (três aparelhos no E2E), RN-46 e RN-47 cobertas |
| Testes locais e E2E | Vitest 268/268, lint, typecheck e build limpos; E2E 111 passaram e 6 pulados (pulos condicionais em toque), axe WCAG A/AA sem violações (15/12/2026) |
| Revisão independente | Reprovado por 1 bloqueante (B1, perda de foco no carrossel), corrigido com teste antes |
| ADR-006 | Ainda com `status: proposto`. Não muda contrato nem porta; o `tech-lead` deve marcá-lo aprovado antes do commit (não bloqueia o DoD) |
| Pendente | CI verde em 16/12/2026 com PostgreSQL (run 49742870221) para o critério de integração (item Sem estoque fora dos destaques no banco) |

## Ajuste visual do carrossel (28/12/2026, pedido do Kenzo)

- Setas numa faixa própria ao lado do cartão; indicadores centralizados na parte livre da foto; cartões com a mesma altura em cada faixa de largura.
- A partir de 640 px a foto anda para a esquerda (`desvio` em `banners.tsx`) e o próprio arquivo, espelhado, completa o fundo à direita.
- "Pausar banners" sai da vista com mouse e toque e aparece no foco do teclado. O RNF-30 e o WCAG 2.2.2 continuam atendidos por esse botão; quem usa só toque não tem um botão visível para parar o avanço.
- Os cartões dividem a mesma linha da grade e têm a altura do maior. A altura fixa da primeira versão falhava onde a fonte ocupa mais espaço (visto no CI, em Linux, 29/12/2026).
- Teste: "setas do carrossel não encostam no cartão de informações", em `home-navegacao.spec.ts` (8 larguras, com letras normais e largas).
