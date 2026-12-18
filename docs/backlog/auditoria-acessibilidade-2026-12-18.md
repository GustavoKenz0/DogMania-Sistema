# Auditoria de acessibilidade do frontend — 18/12/2026

Alvo: WCAG 2.2 AA. Skill `agent-skills:accessibility-engineering` (`/agent-skills:a11y`) + subagente `accessibility-auditor` + verificações axe existentes e novas.

**Conclusão:** não há conformidade integral comprovada. O axe não acusa violação em nenhuma página ou estado, e 2 falhas AA confirmadas foram corrigidas. Restam 20 achados (11 médios, 9 baixos) e testes que dependem de leitor de tela e de alto contraste, que não foram feitos.

## Escopo

- **Público:** home, catálogo, produto, política de privacidade, página não encontrada, cabeçalho, menu de categorias, rodapé, carrossel.
- **Painel:** login, recuperar senha, painel (lista de produtos), novo produto, editar produto, categorias, histórico, alertas. O código de redefinir senha foi revisado, mas a tela não entrou na varredura.
- **Estados:** carregando, vazio, falha (500) e indisponível (503) em cada página acima; sucesso já coberto pelos E2E existentes.
- **Viewports:** celular (Pixel 7, 412×839), tablet (820×1180), computador (1280×720), mais 320 px de largura para reflow.
- **Navegadores:** Edge 159.0.4402.55, Chrome 159.0.8154.59 e Brave 1.101.66, sempre o executável instalado.

## Métodos

1. **axe automatizado.**
   - Os 9 arquivos E2E existentes já rodavam axe (WCAG 2.1 A/AA), quase sempre só no sucesso.
   - O arquivo novo `frontend/e2e/acessibilidade-estados.spec.ts` roda axe com `wcag22aa` em 13 páginas × 4 estados × 3 viewports.
2. **Verificações automatizadas além do axe** (no mesmo arquivo, projeto computador):
   - **Foco visível em cada parada do Tab** (SC 2.4.7): outline ou sombra presentes.
   - **Movimento reduzido:** nenhuma animação rodando com `prefers-reduced-motion: reduce`.
   - **Reflow em 320 px** sem rolagem horizontal (SC 1.4.10).
   - **Foco não escondido sob o cabeçalho fixo** (SC 2.4.11), subindo com Shift+Tab pelo catálogo.
3. **Revisão manual por leitura de código e CSS** (subagente `accessibility-auditor`):
   - teclado e foco, nomes e estados, formulários, regiões vivas, reflow e espaçamento de texto, movimento;
   - contraste calculado pela fórmula WCAG a partir dos tokens.
4. **Diagnóstico no navegador real** para confirmar as falhas de reflow (elemento que estoura) e de foco coberto.

## Limitações

- **Leitor de tela:** nenhum foi executado (NVDA, JAWS, VoiceOver). O que é anunciado de fato, inclusive anúncios duplicados ou perdidos, não foi verificado.
- **Alto contraste do Windows (forced colors):** não foi renderizado.
- **Zoom:** o de 200%/400% foi aproximado pela largura de 320 px. Espaçamento de texto (SC 1.4.12) só foi avaliado por leitura de CSS.
- **Contraste em hover e sobre fotos:** só por cálculo e leitura de código; o axe não cobre esses casos.
- **Dados:** os estados vêm de API simulada nos testes. O backend real ainda responde 501 nas telas do painel.

## Resultados automatizados

| Verificação | Resultado |
|---|---|
| axe WCAG 2.2 A/AA, 13 páginas × 4 estados × 3 viewports × 3 navegadores | 0 violações |
| Foco visível em cada parada do Tab (13 páginas) | OK |
| Movimento reduzido (13 páginas) | Nenhuma animação rodando |
| Reflow em 320 px | **Falhou** no catálogo (+32 px) e na lista do painel (+20 px). Corrigido. |
| Foco sob o cabeçalho fixo (computador) | **Falhou**: botões "Comprar via WhatsApp" ficavam inteiros atrás do cabeçalho de 182 px. Corrigido. |
| Suíte E2E completa (Edge, Chrome, Brave) | 369 passaram, 0 falharam, 36 pulados em cada navegador (teclado e reflow só no computador; mouse e teclado não se aplicam a toque) |

## Correções feitas

| Problema | SC | Onde | Correção |
|---|---|---|---|
| Rolagem horizontal em 320 px no catálogo e na busca do painel | 1.4.10 (AA) | `catalogo/catalogo.css` (`.catalogo__barra`, `.catalogo__filtros`), `admin/produtos/lista/lista.css` (`.lista-produtos__busca`) | A trilha automática da grade crescia até a largura do campo de busca + botão. Passou a usar `grid-template-columns: minmax(0, 1fr)`. |
| Elemento focado escondido atrás do cabeçalho fixo (≥ 1024 px) | 2.4.11 (AA) | `estilos/base.css`, `componentes/navegacao/Cabecalho.tsx` | O cabeçalho publica a própria altura em `--altura-cabecalho` (ResizeObserver). `html { scroll-padding-top }` usa essa altura + 16 px. |

As duas têm teste E2E que falhava antes e passa depois.

## Pendências

Achados da revisão manual. Nenhum é bloqueante. Origem: subagente `accessibility-auditor`, conferido por leitura de código. Os marcados "plausível" precisam de confirmação no navegador ou no leitor de tela.

| # | Severidade | Onde | SC | Impacto | Recomendação |
|---|---|---|---|---|---|
| 1 | Médio | `componentes/navegacao/navegacao.css:62` (placeholder da busca do cabeçalho, 4,26:1) | 1.4.3 | Texto de ajuda pouco legível | Usar `--cor-texto-suave` (#545e6f) |
| 2 | Médio | `navegacao.css:473` (`.navegacao__abrir`, seta das subcategorias, 2,46:1) | 1.4.11 | Controle pouco visível em telas largas sem mouse | `--cor-texto-suave` ou `--cor-primaria` |
| 3 | Médio (plausível) | `catalogo/catalogo.css:76-78`, `navegacao.css:29-31` (bordas de busca e `select`, ~1,3:1) | 1.4.11 | Campo difícil de identificar para baixa visão | Borda com ≥ 3:1 (ex.: #8a94a6) |
| 4 | Médio | `admin/produtos/lista/lista.css:49-73` (aba ativa: 1,13:1 no fundo, sublinhado 1,71:1) | 1.4.11 / 1.4.1 | Não se percebe qual filtro está ativo | Borda ou sublinhado em `--cor-primaria`, ou ícone de marcado |
| 5 | Médio | `componentes/estado/EstadosDaTela.tsx:141` (`aria-label` sem o texto visível "Tentar de novo") | 2.5.3 | Comando de voz "clicar Tentar de novo" falha | "Tentar de novo atualizar as categorias" ou `aria-describedby` |
| 6 | Médio | `admin/categorias/TelaCategorias.tsx:262`, `ConfirmarExclusao.tsx:53` | 2.4.3 / 2.1.1 / 4.1.2 | Foco cai no `body` ao cancelar; Escape não fecha; `alertdialog` não modal | Devolver o foco ao botão de origem, tratar Escape, `role="group"` como em `ConfirmarExclusaoProduto` |
| 7 | Médio | `admin/produtos/formulario/CampoImagem.tsx:76-84, 114+` | 2.4.3 | Foco cai no `body` quando "Enviar imagem" ou "Remover arquivo" some | Focar o campo de arquivo ou a mensagem de resultado |
| 8 | Médio (plausível) | `admin/produtos/lista/ItemProdutoAdmin.tsx:90`, `ListaProdutosAdmin.tsx:190` | 2.4.3 | Chave de estoque `disabled` perde o foco; numa recusa ele fica no `body` | `aria-disabled` com guarda, ou devolver o foco no erro (mesmo débito da revisão F08–F15) |
| 9 | Médio | `admin/TelaLogin.tsx:45-51`, `TelaRecuperarSenha.tsx:24`, `TelaRedefinirSenha.tsx:53` | 3.3.1 / 4.1.3 | Erro de validação não é anunciado; o foco fica no botão | Focar o primeiro campo inválido, como em `FormularioProduto` |
| 10 | Médio | Site público (título fixo em início, catálogo, produto e 404); `admin/AreaAdmin.tsx:17-19` (título não volta) | 2.4.2 | Abas e histórico sem identificação; leitor de tela anuncia título errado | Hook `useTituloPagina` por rota (produto com o nome) |
| 11 | Médio (plausível) | `catalogo/PaginaCatalogo.tsx:200, 218, 299` | 3.2.2 | No Windows, setas num `select` fechado navegam a cada tecla | Aplicar ao confirmar, ou ao menos `replace` no histórico |
| 12 | Baixo (plausível) | `home/home.css:956-960` (sobretítulo 4,45:1 em degradê) | 1.4.3 | Texto pequeno pouco legível | Escurecer o dourado |
| 13 | Baixo | `home/home.css:242-248` (pontos inativos do carrossel, 2,25:1, < 640 px) | 1.4.11 | Posição do carrossel pouco visível; as setas compensam | Aumentar o contraste |
| 14 | Baixo | `EstadosDaTela.tsx:11` (`aria-busy` permanente na região viva de carregando) | 4.1.3 | O leitor pode adiar o anúncio | Remover `aria-busy` desse elemento |
| 15 | Baixo (manual) | `CategoriasDesatualizadas` (`EstadosDaTela.tsx:136`), `.catalogo__contagem` (`PaginaCatalogo.tsx:148`) | 4.1.3 | Região viva montada já com conteúdo pode não ser anunciada | Testar com NVDA+Chrome e VoiceOver+Safari |
| 16 | Baixo | `EstadosDaTela.tsx:105` (`role="alert"` no aviso de desatualizado) | Recomendação | Com backend intermitente, interrompe o leitor a cada ciclo de releitura | `role="status"`, como nas categorias (ADR-006 §2.8) |
| 17 | Baixo (plausível) | Mudança de rota por cartão, paginação ou atalho | 2.4.3 | Foco vai para o `body` | Focar `h1` ou `#conteudo` a cada troca de rota |
| 18 | Baixo | `componentes/navegacao/MenuCategorias.tsx:374-379` | 4.1.3 | Falha de releitura do menu não anunciada onde não há aviso na página | Anúncio discreto em `status` |
| 19 | Baixo | `catalogo/CartaoProduto.tsx:25-26` (alt = nome + texto do nome) | Recomendação | Nome lido duas vezes | `alt=""`, como no `CartaoDestaque` |
| 20 | Baixo (plausível) | Itens do menu no computador (`nowrap`, `min-width:0`) | 1.4.12 | Com espaçamento ampliado, nomes longos se sobrepõem | Permitir quebra ou reduzir o espaçamento |

## Verificado e conforme (resumo da revisão manual)

- **Estrutura:**
  - `lang="pt-BR"`, link para pular ao conteúdo no site e no painel, um `h1` por página e hierarquia de títulos correta;
  - landmarks nomeados.
- **Foco visível global:** `:focus-visible` de 3 px em #09328f (≥ 9,9:1 nos fundos usados; amarelo no rodapé azul).
- **Menu de categorias:** padrão disclosure (APG), com Escape, setas e `aria-current`.
- **Carrossel:** pausa, para ao receber foco ou o ponteiro, começa parado com movimento reduzido, e `aria-live` só quando está parado.
- **Formulários:**
  - todos os campos têm rótulo, com `aria-invalid`/`aria-describedby` nos erros;
  - `autocomplete` no login e na redefinição de senha;
  - `fieldset`/`legend` no estado do produto.
- **Chave de estoque:** `role="switch"` com `aria-checked`, estado também em texto.
- **Movimento reduzido:** tratado em todas as animações, exceto o esmaecimento do fundo do menu, que não é movimento.
- **Alvos de toque:** ≥ 24 px em todo lugar (a maioria tem 44 px).
- **Imagens:** SVGs decorativos com `aria-hidden`, logo e banners com alt descritivo.
