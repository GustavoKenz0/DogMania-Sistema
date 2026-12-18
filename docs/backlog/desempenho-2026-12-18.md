# Desempenho do frontend: RNF-05, RNF-06 e RNF-07 (18/12/2026)

**Resultado:** no laboratório, só com o frontend, as páginas e ações medidas ficam dentro dos limites dos três requisitos depois das mudanças. Antes, a página inicial no celular reprovava o RNF-05: p95 de 5,02 s contra o limite de 3 s. Depois das mudanças, o p95 é 2,78 s.

**Nenhum requisito foi comprovado de ponta a ponta.** Todos os números abaixo usam a API simulada com resposta imediata. O tempo do backend real soma por cima, e as telas do painel ainda recebem `501` no backend real (ver `verificacao-painel-backend-real-2026-12-17.md`).

## Como medir de novo

```
cd frontend
npm run build
node scripts/medir-desempenho.mjs --rodadas 20 --navegador chrome --saida desempenho.json
```

O script (`frontend/scripts/medir-desempenho.mjs`):
- serve o `dist/` com um servidor próprio que imita o Caddy de produção: gzip, fallback do SPA e cache imutável em `/assets`;
- abre um contexto novo do navegador a cada rodada, ou seja, cache frio, como numa primeira visita;
- limita a rede e a CPU pelo protocolo do DevTools.

Os resultados completos estão nos arquivos ao lado: `desempenho-2026-12-18-antes.json` (commit 9a9c3a4) e `desempenho-2026-12-18-depois.json`.

## Condições de teste

| Item | Valor |
|---|---|
| Navegador | Google Chrome 159.0.8154.108 instalado, Windows 11, via Playwright 1.66 |
| Celular (rede móvel comum) | Tela de 412 × 823 com DPR 2,625, toque. **4G lento do Lighthouse:** 150 ms de RTT, 1,6 Mbit/s de download, 750 kbit/s de upload. CPU 4× mais lenta. |
| Computador (rede doméstica) | Tela de 1350 × 940 com DPR 1. 40 ms de RTT, 10 Mbit/s. CPU sem redução. |
| Limitação | Por requisição, pelo protocolo do DevTools (`Network.emulateNetworkConditions`, `Emulation.setCPUThrottlingRate`). Não é a simulação "Lantern" do Lighthouse. |
| API | Interceptada (`page.route`) e respondida sem atraso, no formato do contrato `openapi-v0.json`. 1.000 produtos no total, 24 por página. |
| Imagem dos produtos | Uma única imagem WebP de 800 × 800 servida pelo site com a mesma limitação de rede. Tinha 35,0 KB antes e 30,8 KB depois, porque a foto-base do banner 2 mudou de formato. Essa diferença vale cerca de 20 ms a 1,6 Mbit/s. |
| Amostras | 20 cargas por página e perfil, e 20 sequências de interações por perfil. O p95 é o 19º de 20 valores (posição mais próxima). |

### O que conta como "utilizável" (RNF-05)

"Utilizável" é o maior destes três momentos:
- o conteúdo principal na tela:
  - **início:** foto do banner carregada, título e destaques;
  - **catálogo:** 24 cartões e o campo de busca;
  - **produto:** título e botão do WhatsApp;
  - **painel:** formulário de entrada, ou a lista com 24 produtos;
- o LCP;
- o fim da última tarefa longa iniciada antes disso.

Tela vazia e indicador de carregando não contam.

### Como as interações foram medidas (RNF-06 e RNF-07)

O tempo vai do evento do usuário (`event.timeStamp`) até o quadro em que o resultado novo aparece. "Resultado novo" é o marcador da resposta nova na lista, ou o texto de confirmação, como "…cadastrado." ou "…salvas.". A margem de erro é de cerca de um quadro (16 ms).

## Resultados antes e depois (p95, em ms)

### RNF-05: páginas utilizáveis em até 3 s

| Página | Celular, antes | Celular, depois | Computador, antes | Computador, depois | Limite |
|---|---|---|---|---|---|
| Início | **5.016** ❌ | 2.776 ✅ | 996 | 596 | 3.000 |
| Catálogo | 1.998 | 1.793 | 600 | 540 | 3.000 |
| Produto | 2.684 | 2.220 | 552 | 496 | 3.000 |
| Painel: entrada (sem sessão) | 1.752 | 2.120 | 404 | 656 | 3.000 |
| Painel: lista (com sessão) | 2.448 | 2.053 | 424 | 648 | 3.000 |

Outras métricas no celular, mediana antes e depois:

| Página | FCP | LCP | TBT | Transferido |
|---|---|---|---|---|
| Início | 1.804 → 1.636 | 4.944 → 2.740 | 720 → 694 | 806 → 377 KB |
| Catálogo | 1.768 → 1.576 | 1.768 → 1.576 | 547 → 505 | 344 → 257 KB |
| Produto | 1.708 → 1.468 | 2.632 → 2.132 | 637 → 527 | 332 → 244 KB |
| Painel: entrada | 1.520 → 1.280 | 1.724 → 1.988 | 335 → 269 | 294 → 239 KB |

O painel ficou cerca de 0,3 s mais lento para abrir: agora baixa seu próprio pacote de JS depois do pacote da loja (ver as mudanças). Continua com folga sob os 3 s.

### RNF-06: busca e navegação no catálogo em até 2 s (só o frontend)

| Interação | Celular, antes | Celular, depois | Computador, antes | Computador, depois | Limite |
|---|---|---|---|---|---|
| Busca | 209 | 221 | 58 | 50 | 2.000 |
| Categoria | 98 | 103 | 30 | 31 | 2.000 |
| Subcategoria | 100 | 101 | 33 | 34 | 2.000 |
| Só promoções | 77 | 92 | 28 | 28 | 2.000 |
| Ordenação | 77 | 79 | 19 | 20 | 2.000 |
| Próxima página | 93 | 105 | 46 | 45 | 2.000 |

As diferenças entre antes e depois ficam dentro da variação entre rodadas. Nenhuma mudança mexeu nesse caminho.

### RNF-07: confirmação de salvar ou atualizar em até 3 s (só o frontend)

| Ação | Celular, antes | Celular, depois | Computador, antes | Computador, depois | Limite |
|---|---|---|---|---|---|
| Trocar estoque na lista | 135 | 139 | 23 | 36 | 3.000 |
| Cadastrar produto | 154 | 168 | 46 | 29 | 3.000 |
| Salvar edição | 147 | 148 | 44 | 28 | 3.000 |

## Tamanho do JavaScript e das imagens fixas

Os tamanhos estão em KiB e foram medidos nos arquivos do build. O gzip usa o nível 9, e o Caddy pode entregar zstd.

| Arquivo | Antes | Depois |
|---|---|---|
| JS da loja (`index-*.js`) | 406,3 (gzip 120,8) | 323,1 (gzip 99,5) |
| JS do painel (`SitePainel-*.js`), baixado só no painel | dentro do anterior | 86,2 (gzip 24,0) |
| CSS da loja | 71,8 (gzip 12,3) | 51,6 (gzip 9,5) |
| CSS do painel | dentro do anterior | 20,2 (gzip 3,7) |
| Banner 1 / 2 / 3, versão que o celular baixa | JPG 2000 px: 460,4 / 262,6 / 439,8 | WebP 1280 px: 119,2 / 32,7 / 81,2 |
| Banner 1 / 2 / 3, maior versão | JPG 2000 px (os mesmos acima) | WebP 2000 px: 258,5 / 75,2 / 237,8 |
| Logo do cabeçalho | PNG 84,9 | WebP 25,7 |

Valores registrados antes e o que foi conferido:
- **"Logo de 87 KB"** (ADR-006): confirmado. O PNG tinha 86.972 bytes, ou 84,9 KiB.
- **Banners de "471/269/450 KB"**: confirmados. Eram 471.404, 268.933 e 450.329 bytes. Nesta tabela aparecem em KiB.
- **JS de "416 kB, 125 kB gzip"**: é o valor do Vite, em kB decimais. Equivale a 406,3 KiB, com 120,8 KiB em gzip nível 9.

## Mudanças feitas, uma por vez, com o efeito medido

Rodadas curtas de 5 cargas, só da página inicial e das páginas públicas, para atribuir o efeito de cada mudança. Os números de "antes e depois" acima vêm das rodadas de 20.

| # | Mudança | Medido no início, celular (p95) | Decisão |
|---|---|---|---|
| 1 | Banners em WebP com `srcset`/`sizes` em 5 larguras e `fetchpriority="high"` só no primeiro (`Carrossel.tsx`, `banners.tsx`). No celular, o navegador baixa a versão de 1280 px. | 5.016 → 3.156 | Mantida |
| 2 | Painel em pacote de JS separado (`React.lazy` em `App.tsx`, `admin/SitePainel.tsx`). Se o pacote não carregar depois de uma publicação nova, a página recarrega uma vez; se falhar de novo, aparece a tela de falha (`admin/importarComRecarga.ts`). | 3.156 → 3.056. Catálogo: 1.998 → 1.791. Produto: 2.684 → 2.384. Painel entrada: 1.752 → 2.056. | Mantida: ganho nas 3 páginas públicas, acima da variação; o painel continua com folga |
| 3 | Logo em WebP com transparência, qualidade 90 (`Cabecalho.tsx`) | 3.056 → 2.708 | Mantida |

Por que estas e nesta ordem:
- Na cascata de downloads do início no celular, a foto do banner e a logo começavam juntas, aos 1,28 s. Disputavam a banda com 6 arquivos de fonte (cerca de 80 KB).
- A foto terminava aos 3,04 s.
- A primeira tela mostra o banner recortado em 16:10, com cerca de 1.000 px de largura física. O arquivo de 2000 px era quase todo desperdício.

### Qualidade visual

- **Banners:** PSNR em luminância de 37,8 a 42,5 dB contra o original na mesma largura, com qualidade WebP 80. Gerados pelo codificador WebP do próprio Chrome (`canvas.toBlob`).
- **Logo:** 36,6 dB em RGBA. Conferida ampliada lado a lado com o PNG, sem diferença visível.
- **Originais:** os JPGs e o PNG originais continuam no histórico do git (commit 9a9c3a4). O arquivo oficial da marca continua em `docs/assets/marca/`.

### Créditos, acessibilidade e comportamento preservados

- `public/banners/CREDITOS.md` cobre as versões novas (`banner-N-*.webp`) e diz de onde vieram.
- O texto alternativo de cada banner e da logo não mudou. `width`/`height` continuam 2000 × 1000, então o espaço é reservado do mesmo jeito.
- O carrossel mantém foco, teclado e pausa sem alteração. O teste do carrossel confere `srcset`, `sizes`, a prioridade só do primeiro e o `lazy` dos demais.
- O painel carregado sob demanda mostra "Abrindo o painel…" num `role="status"`.

### Proteção contra regressão

`frontend/orcamento/imagens.test.ts` roda com o Vitest e falha se:
- algum banner faltar em alguma largura ou sair de WebP;
- a versão de 1280 px passar de 130 KB, ou a de 2000 px passar de 270 KB;
- a logo passar de 30 KB.

## O que não pôde ser medido por depender do backend

- **RNF-05 com dados reais:**
  - o TTFB e o tempo de `/api/loja`, `/api/categorias`, `/api/destaques`, `/api/produtos` e `/api/produtos/{id}`. As rotas públicas existem no backend, mas não havia backend com PostgreSQL e 1.000 produtos rodando nesta medição (o Docker estava parado);
  - o peso real das fotos de produto, que vêm do armazenamento ou de endereço HTTPS externo (RN-14). Elas podem virar o LCP do produto e do catálogo.
- **RNF-06:** o tempo do servidor para busca, filtros, ordenação e contagem com 1.000 produtos. Restam cerca de 1,78 s de folga no celular (2 s menos o p95 do frontend de 221 ms).
- **RNF-07:** salvar, cadastrar e trocar estoque no backend real respondem `501`. Ficam fora: validação, gravação, auditoria, envio de imagem (até 5 MB) e reprocessamento em WebP. Restam cerca de 2,8 s de folga no celular.
- **O "95% dos acessos" de verdade:** pede dados de campo (RUM) em produção. Hoje não há coleta de métricas de usuários reais. O p95 aqui é de laboratório, num único computador e num único navegador.
- **Rede real:** HTTP/2 ou HTTP/3, TLS e zstd no Caddy da VPS não entraram. O servidor de medição usa HTTP/1.1 local com gzip.

## Achados registrados, sem correção nesta rodada

Nenhum desses limites é dos RNF-05/06/07. As medições não justificaram mexer neles agora.

- **CLS do catálogo no computador: 0,32** (p95; meta de Core Web Vitals ≤ 0,1).
  - O indicador de carregando ocupa uma linha. Quando os 24 cartões chegam, o rodapé visível desce.
  - Os seletores de categoria só aparecem quando as categorias chegam (`PaginaCatalogo.tsx`).
  - Recomendação: reservar a altura da grade (esqueleto) e deixar os seletores sempre na tela, desabilitados até carregar.
  - Severidade: média. Não muda o tempo para usar a página, mas o conteúdo pula.
- **CLS do produto no celular: 0,18.** Mesmo padrão: o indicador de carregando vira o detalhe inteiro. Mesma recomendação.
- **TBT de 500–700 ms no celular** nas páginas públicas: parse e execução do JS da loja com a CPU 4× mais lenta. Não impediu nenhuma página de cumprir o limite.
  - Próximo passo, se precisar: separar o catálogo e o produto do pacote do início e importar só o subconjunto latino das fontes. O CSS das fontes traz `@font-face` de cirílico, vietnamita e devanágari, que não são baixados, mas incham o CSS.
- **Cache dos banners:** `deploy/caddy/Caddyfile` não define `Cache-Control` para `/banners/*` nem para `/marca/*`. Visitas seguintes dependem do cache heurístico do navegador. Não afeta a primeira visita.

## Verificações executadas

- **Vitest:** 715/715 (712 da suíte mais 3 do orçamento de imagens).
- **tsc e eslint:** 0 erros.
- **E2E:** Edge, Chrome e Brave, cada um com celular, tablet e computador.
  - Chrome e Brave: 369 passaram, 0 falharam, 36 pulados.
  - Edge: 1 falha na primeira rodada (`historico-alertas.spec.ts`).
    - `getByLabel("Ação")` sem `exact` também casava com "Valores antes e depois: R**ação** Premium". Com o painel sob demanda, a lista já estava na tela quando o teste usou o seletor.
    - O seletor passou a ser exato, sem mudar nenhuma asserção. Depois: 120/120 em cada navegador, com 5 repetições do arquivo, e a suíte completa do Edge de novo com 369 passaram, 0 falharam, 36 pulados.
