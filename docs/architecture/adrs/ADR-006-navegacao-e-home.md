---
id: ADR-006
title: Navegação, home e estados (Lote 1D — F01, F02, F17)
type: adr
status: aprovado
date: 2026-12-15
roles: [tech-lead, product-design, appsec-security, mid-development, qa-sdet]
---

# ADR-006 — Navegação, home e estados (Lote 1D)

**Status:** Aprovado pelo `tech-lead` em 16/12/2026 (Lote 1D, após revisão independente e laudo de DoD)
**Papéis:** `tech-lead` (decisão), `product-design` (acessibilidade WCAG AA), `appsec-security` (links externos, CSP), `mid-development`, `qa-sdet`

## 1. Contexto

O Lote 1D é só frontend e trabalha contra o contrato v0 congelado ([ADR-002](ADR-002-contrato-v0-e-portas.md)), com `GET /api/destaques` (Lote 1B), `GET /api/categorias` (Lote 1C) e `GET /api/loja`. Histórias: [US-F01](../../backlog/user-stories/US-F01.md), [US-F02](../../backlog/user-stories/US-F02.md), [US-F17](../../backlog/user-stories/US-F17.md). Nenhuma mudança de contrato ou de porta foi necessária.

## 2. Decisões

### 2.1 Endereço do catálogo (F02, F17, RN-26)
- Parâmetros com os mesmos nomes do contrato: `busca` (até 100 caracteres), `categoria` e `subcategoria` (UUID). "Todos" é `/catalogo` sem `categoria` (RN-09).
- Um único módulo, `frontend/src/componentes/navegacao/filtrosCatalogo.ts`, lê (`lerFiltros`), valida contra o cadastro (`validarFiltros`) e monta (`urlCatalogo`) o endereço. A página do catálogo (Lote 1B, [ADR-004](ADR-004-catalogo-publico.md)) usa o mesmo módulo, para cabeçalho e página não divergirem.
- Valor sem o formato vira "sem filtro"; categoria excluída cai junto com a subcategoria; subcategoria de outra categoria cai. Nada disso mostra erro ao visitante.
- No catálogo, o clique numa categoria mantém a busca e descarta a subcategoria; a busca do cabeçalho mantém categoria e subcategoria.

### 2.2 Menu de categorias (F02, RNF-27 a RNF-31)
- Padrão "disclosure navigation" da WAI-ARIA APG, não `role="menu"`: o link da categoria sempre filtra; um botão ao lado ("Subcategorias de X", `aria-expanded`, `aria-controls`) abre o painel. Assim o menu nunca substitui o clique.
- Mouse abre por passagem só em aparelho com `(hover: hover) and (pointer: fine)` e tela de 768 px ou mais (`pointerType === "mouse"`; toque nunca abre por passagem). Clique de mouse no botão confirma a abertura em vez de fechar o que a passagem abriu. Teclado: Enter/Espaço alternam, Seta para baixo/cima abre e foca a primeira/última opção, setas, Home e End percorrem, Escape fecha e devolve o foco ao botão quando o foco estava dentro do item (ou da lista) que fechou; com o foco em outro lugar, fecha sem mexer nele. Clique fora, clique no fundo escurecido, saída do foco do item e escolha de uma opção fecham. Depois de escolher, o foco vai para `#conteudo`.
- Abaixo de 768 px, as categorias ficam atrás do botão "Categorias" e os painéis abrem dentro da lista (sanfona); a partir de 768 px a barra é horizontal com painel suspenso.
- Fundo escurecido com `--fundo-escurecido`, num portal em `<body>` abaixo do cabeçalho (`--camada-fundo-menu` < `--camada-cabecalho`), com transição `--transicao-fundo` que vira 0 com movimento reduzido.
- Estado do menu em redutor puro (`estadoMenu.ts`), testado isoladamente.

### 2.3 Home (F01, RN-30, RN-46, RN-47)
- Logo oficial copiada de `docs/assets/marca/` para `frontend/public/marca/logo-dogmania.png`, recortada e reduzida a 480 × 317 (87 KB, contra 424 KB do original). Tokens novos: `--cor-marca-azul` (#13297a) e `--cor-marca-amarelo` (#f6b40e), com contraste conferido (branco/azul 12,9:1; azul/amarelo 7,0:1). A logo fica no cabeçalho; o título da home é texto. *Atualização de 18/12/2026 (RNF-05):* a logo passou a `logo-dogmania.webp` (WebP com transparência, 26 KB) e os banners a WebP em 5 larguras com `srcset`; medição em `docs/backlog/desempenho-2026-12-18.md`.
- Três banners com as fotos do site anterior (`frontend/public/banners/banner-{1,2,3}.jpg`, Unsplash, créditos em `CREDITOS.md`), servidas pelo próprio site (CSP `img-src 'self'`), cada uma com `alt` descritivo. Até 16/12/2026 eram SVG inline próprios; o Kenzo trocou pelas fotos. Destinos internos: catálogo e buscas por "ração" e "brinquedo", sem fixar categorias no código.
- Carrossel no padrão "carousel" da APG: botão "Pausar/Retomar banners" (WCAG 2.2.2) no canto do banner e primeiro na ordem de foco, banners com `aria-roledescription="slide"`, setas, indicadores (`aria-current`), Seta para a esquerda/direita, deslizar no toque. Pausa temporária enquanto houver ponteiro, foco de teclado ou dedo na tela; ao terminar, retoma com 6 s completos. Foco vindo de clique não prende a pausa. Se a troca de banner (setas do teclado ou deslize) acontece com o foco dentro do banner que vai sumir, o foco passa para o link do novo banner (WCAG 2.4.3); vindo de toque, esse foco não segura a pausa. Com `prefers-reduced-motion`, começa parado; o visitante pode ligar o avanço pelo botão. `aria-live="off"` enquanto avança sozinho e `polite` quando parado. *Atualização de 28/12/2026 (Kenzo):* o botão de pausa só aparece no foco do teclado; com mouse e toque ele fica fora da vista.
- Destaques: a tela mostra a ordem do servidor, limita a 4 e remove repetidos. A seção chama-se "Novidades da loja", nunca "mais vendidos" (RN-30). Preço formatado sem ponto flutuante. A imagem do cartão tem `alt=""`, porque o nome do produto já é o texto do link.
- **Mapa:** o contrato não traz link de mapa. O atalho usa `https://www.google.com/maps/search/?api=1&query=<endereço, cidade - UF, CEP>` montado de `GET /api/loja`, sem chave de API e sem mudar o contrato.

### 2.4 Links externos (appsec)
- WhatsApp: usa `link_whatsapp` só se for `https:` em `wa.me` ou `api.whatsapp.com`; senão monta `https://wa.me/<dígitos>` de `whatsapp` (10 a 15 dígitos); sem dígitos válidos, o link não aparece. Função única `linksDaLoja.ts`, também usada pelo Lote 1B.
- Todo link externo abre com `target="_blank" rel="noopener noreferrer"` e avisa "(abre em nova aba)" ao leitor de tela.
- CSP do Caddy (`style-src 'self'`, `img-src 'self' https: data:`) respeitada: sem atributo `style`, SVG inline sem script, cores do SVG em atributo literal (o `var()` não vale em atributo SVG).

### 2.5 Estados e cliente HTTP (F17)
- `Falha`, `Indisponivel` e `TelaComRecurso` aceitam ações extras (`acoes`/`acoesFalha`), usadas para o contato com a loja (RF-CLI-01, RF-CLI-09). O vazio nunca recebe essas ações.
- `ErroApi.incerto`: `true` quando uma escrita (POST/PUT/DELETE) cai por rede ou recebe 502/504, porque o servidor pode ter gravado. A tela deve reler o estado antes de repetir. 503 não é incerto (recusa antes de gravar, ADR-003). Leituras nunca são incertas.
- Resposta 200 cujo corpo não é JSON (ex.: proxy devolvendo HTML) vira `ErroApi("erro")`, nunca lista vazia.

### 2.6 Sincronização entre abas (F17, RF-COM-04)
- `frontend/src/sincronizacao/canalCatalogo.ts`: `avisarMudancaCatalogo("produtos" | "categorias")`, a ser chamado pelos Lotes 2 **depois da confirmação do servidor**; `useMudancasCatalogo(tipo, recarregar)` nas telas que mostram esses dados (cabeçalho: categorias; home: produtos).
- Transporte: `BroadcastChannel("dogmania:catalogo")`; sem ele, evento `storage` do `localStorage`; sem nenhum, só a própria aba é avisada. Ouvintes da própria aba são avisados diretamente (painel atualiza sem recarregar).
- O aviso leva só `{id, tipo, em}`. Ids já vistos são ignorados (no máximo 50 lembrados), e mensagens de tipo desconhecido são descartadas. Quem recebe sempre relê do servidor. Repetir uma recarga nunca repete a ação.
- **Pendências registradas (revisão de 15/12/2026, não implementadas):**
  - S7: ao receber o aviso de outra aba, a tela volta a "carregando" enquanto relê; o ideal é manter os dados atuais até a resposta chegar (mudança no `useRecurso`). Resolvido em 17/12/2026: o `useRecurso` ganhou `atualizar` (§2.7) e os ouvintes públicos (cabeçalho, home e catálogo) o usam.
  - S9: `GET /api/loja` é pedido mais de uma vez por página (cabeçalho, home e rodapé do 1B). Cache ou contexto compartilhado: decisão do Lote 4. Resolvido em 17/12/2026 (§2.8).
- **Fora deste lote:** a atualização periódica do catálogo aberto (RF-COM-04, 3º critério) fica com a página do catálogo (Lote 1B) ou com o Lote 4; o utilitário não faz consultas sozinho.

### 2.7 Atualização periódica do catálogo aberto (RF-COM-04, 3º critério — 17/12/2026)
- `useRecurso` ganha `atualizar` e `pendente`. `atualizar` relê com as mesmas dependências e mantém o resultado atual na tela até a resposta chegar (base do S7). A resposta bem-sucedida substitui o estado. Uma falha com dados na tela os mantém como `sucesso` com `desatualizado: "falha" | "indisponivel"`; o `TelaComRecurso` desenha o aviso `Desatualizado` ("podem estar desatualizados", `role=alert`, "Tentar novamente" com `atualizar`). Sem dados anteriores (vazio, falha), a falha é a comum. Dependências novas (outro filtro) voltam a "carregando" e nunca herdam dados de outra consulta. Pedido cancelado (chave nova ou saída da tela) é ignorado, então resposta antiga nunca sobrescreve a nova. `recarregar` continua visível ("Tentar novamente").
- `hooks/useAtualizacaoPeriodica(atualizar, ocupado, intervaloMs)`: um relógio por vez, agendado só sem pedido em andamento; o intervalo conta do fim do pedido anterior, então nunca há duas consultas periódicas ao mesmo tempo. Aba oculta (`visibilitychange`): nenhum relógio. Ao voltar, relê na hora se o intervalo já passou, ou espera o que falta. Desmontar limpa relógio e ouvinte.
- `PaginaCatalogo` liga os dois com `INTERVALO_ATUALIZACAO_CATALOGO_MS = 60_000` (`catalogo/parametros.ts`). Os requisitos não fixam o intervalo; 60 s é escolha do projeto. A consulta usa os mesmos filtros, ordem e página; o endereço não muda. Se a página atual deixar de existir, vale a regra de sempre (volta à página 1, RN-48).
- S7 (17/12/2026): cabeçalho (categorias), home (destaques, promoções, categorias) e catálogo (produtos e categorias, ouvinte novo) passam `atualizar` ao `useMudancasCatalogo`. Releitura que falha: catálogo avisa "Não foi possível confirmar a disponibilidade dos produtos agora. A lista abaixo pode estar desatualizada." com WhatsApp; destaques usam o aviso padrão; o menu mostra "Não foi possível atualizar as categorias. Tentar de novo"; a faixa de promoções some (preço especial não fica sem confirmação). Os seletores de categoria do catálogo e os atalhos da home seguem com a taxonomia anterior e mostram `CategoriasDesatualizadas` (17/12/2026): `role=status` discreto, "Não foi possível atualizar as categorias. As opções/Os atalhos podem estar desatualizad(a)s." e "Tentar de novo" (`atualizar`, `aria-disabled` enquanto relê). Os controles seguem utilizáveis; o aviso some no sucesso, não aparece na carga inicial sem dados e não é recriado (nem reanunciado) a cada falha repetida. A lista do painel mantém o mecanismo próprio (`ultimo` + `aria-busy`, Lote 2A) e não mudou.

### 2.8 Dados da loja compartilhados (S9 — 17/12/2026)
- `componentes/layout/ProvedorLoja.tsx`: contexto React com um `useRecurso` de `GET /api/loja`, sem biblioteca nem cache novo. Fica no `Layout` do site público, então cabeçalho, páginas (home, catálogo, produto) e rodapé leem o mesmo estado: uma solicitação por montagem do layout.
- Navegar entre rotas públicas não desmonta o `Layout`: os dados continuam, sem nova solicitação. Recarregar a página do navegador faz uma nova.
- Carregando, falha, indisponível e "Tentar novamente" continuam iguais; a nova tentativa de qualquer consumidor (ex.: rodapé) atualiza todos.
- `useRecursoLoja`/`useDadosLoja` fora do provedor lançam erro de montagem em vez de pedir por conta própria. O painel não usa o `Layout` e não carrega esses dados.

## 3. STRIDE resumido (`appsec-security`)

| Ameaça | Superfície | Mitigação |
| --- | --- | --- |
| Spoofing | Link de WhatsApp/mapa adulterado | Lista de hosts https; fallback montado de dígitos; mapa com `URLSearchParams` |
| Tampering | Parâmetros do endereço | UUID validado, busca cortada em 100, filtros validados contra o cadastro |
| Information disclosure | Aviso entre abas | Só id, tipo e momento; nenhum dado de produto ou sessão |
| DoS | Mensagens repetidas entre abas | Deduplicação por id; recarga só de leitura |
| Elevation / XSS | Nomes de categoria e produto | Renderizados como texto pelo React; `dangerouslySetInnerHTML` proibido no lint |

## 4. Consequências
- Lotes 2 ganham `avisarMudancaCatalogo` e `ErroApi.incerto` sem mudar o contrato.
- `filtrosCatalogo.ts` e `linksDaLoja.ts` passaram a ser API compartilhada com o Lote 1B: mudanças de assinatura exigem avisar o lote.
- Banners são código; trocar foto ou texto é mudar `frontend/public/banners/` e `frontend/src/home/banners.tsx`.
