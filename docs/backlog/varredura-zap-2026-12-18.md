# Varredura de segurança do frontend com OWASP ZAP (18/12/2026)

**Situação: parcial.** A varredura pública foi concluída antes das correções. A varredura autenticada completa e a repetição das duas depois das correções **não foram concluídas**: o Docker parou de responder e não foi reiniciado. Os achados abaixo foram confirmados ou descartados à mão.

Este documento não declara a aplicação segura. Uma varredura automatizada encontra só parte dos problemas, e nove rotas do painel ainda não existem no backend (`501`).

## Ambiente e configuração

| Item | Valor |
|---|---|
| Alvo | Pilha Docker descartável `dogmania-zap` (Caddy, API e PostgreSQL), `DOGMANIA_AMBIENTE=producao`, HTTPS com a CA local do Caddy |
| Isolamento | Rede Docker `--internal`: o ZAP alcança só `https://dogmania.internal`. Produção e a pilha de desenvolvimento não foram varridas |
| Dados | 30 produtos fictícios, um produto com textos hostis e uma conta ADMIN descartável. Nenhum dado, credencial ou arquivo real |
| ZAP | 2.17.1, imagem oficial fixada por digest em `scripts/zap/varrer.sh` |
| Planos | `scripts/zap/publico.yaml` (sem sessão) e `scripts/zap/painel.yaml` (com sessão e CSRF) |
| Regras ativas | Força e limiar médios, até 45 min no total e 6 min por regra |

Como repetir, com a pilha `dogmania-zap` no ar, a API em `https://localhost:8443` e a rede `dogmania-zap-isolada`:

```
scripts/zap/varrer.sh publico PASTA_FORA_DO_REPOSITORIO
ZAP_EMAIL=... ZAP_SENHA=... scripts/zap/varrer.sh painel PASTA_FORA_DO_REPOSITORIO
```

A pasta de saída guarda a sessão em texto; por isso os relatórios brutos não estão no repositório.

## Execuções

| Execução | Versão | Resultado |
|---|---|---|
| Pública | Antes das correções | Concluída. Contrato: 29 URLs; spider: 71; spider AJAX: 622; varredura ativa: 14 min 51 s |
| Painel, completa | Antes das correções | **Não vale como autenticada.** O ZAP não expandiu as variáveis da sessão e quase todas as rotas administrativas responderam `401`. Serve só como teste sem sessão |
| Painel, ensaio | Depois das correções do Caddy | Autenticada (`200`, `201`, `204`, `409`, `422`, `501`), mas com limite de 1 min de varredura ativa e sem spider AJAX |
| Pública e painel, completas | Depois das correções | **Não concluídas** (Docker parado). Nenhum relatório gerado |

A falha de autenticação só apareceu ao contar as respostas no log da API: a conferência final da sessão dava `200` porque usava o cookie certo por fora do ZAP. Agora `scripts/zap/preparar.mjs` grava a sessão e ids reais no plano, e `varrer.sh` reprova a execução que não chegar às rotas.

**URLs cobertas na varredura pública:** `/`, `/catalogo` com filtros e busca, `/produto/{id}`, `/politica-de-privacidade`, `/dogmania-painel` (login e recuperação), `/assets/*`, `/imagens/*`, `/health/*` e as rotas do contrato `docs/api/openapi-v0.json`, as de `/api/admin` como visitante. **Não cobertas pelo ZAP:** as telas do painel depois do login.

## Alertas do ZAP

| Alerta | Risco no ZAP | Veredito | Evidência |
|---|---|---|---|
| 10035 HSTS ausente em `/imagens/nao-existe.webp` | Baixo | **Confirmado, corrigido** | As respostas `404` e `413` geradas pelo Caddy saíam sem nenhum cabeçalho de segurança |
| 10055 CSP com curinga (`img-src https:`) | Médio | Real, **risco aceito** | A RN-14 permite imagem por endereço HTTPS de qualquer site. `script-src`, `style-src` e `connect-src` seguem `'self'`. Trocar por lista fixa exige mudar a regra de negócio |
| 40018 Injeção de SQL em `PUT /api/admin/categorias/{id}` e subcategorias (ensaio) | Alto | **Falso positivo** | A resposta muda porque devolve o nome gravado. O log do PostgreSQL mostra o texto como parâmetro (`$1`, `$2`), e `pg_sleep(5)` voltou em menos de 1 s |
| 6 Travessia de diretório nas mesmas rotas (ensaio) | Alto | **Falso positivo** | O "ataque" foi o próprio id, gravado como nome. `../../../../etc/passwd` também foi só gravado como texto; a rota não abre arquivos |
| 10027 Comentário suspeito no JS | Informativo | Falso positivo | Trecho de código minificado com a palavra `query` |
| 10015 Cache-Control a revisar | Informativo | Sem ação | Rotas públicas, ou já com `no-store` |
| 10104 Variação por User-Agent | Informativo | Falso positivo provável | Só em login e recuperação, rotas com limite de tentativas (`429`) durante a varredura. Não foi reproduzido à parte |
| 10109 Aplicação web moderna | Informativo | Sem ação | Só descreve o SPA |

## Achados manuais

| # | Severidade | Achado | Situação |
|---|---|---|---|
| A | Média | Arquivo inexistente em `/assets/` devolvia o `index.html` com `200` e cache `immutable` de 1 ano. Depois de uma publicação, o navegador podia guardar HTML no lugar de um pacote JS | **Corrigido**: `404` com `no-store` |
| B | Baixa | `404` e `413` do Caddy sem CSP, HSTS, `nosniff` e `X-Frame-Options`, e com `Server: Caddy` | **Corrigido**, e o `502` também sai protegido |
| C | Baixa | O Caddy trocava a CSP da API (`default-src 'none'`) e o `Referrer-Policy: no-referrer` pelos do site, mais abertos | **Corrigido**: vale o cabeçalho da API quando existe. A CSP do site não mudou |
| D | Baixa | `urlSeguraParaPrevia` aceitava caminho com tab ou quebra de linha (`/<tab>/evil.example`), que o navegador lê como outro site. Na tela, a validação do formulário já barrava o pedido; a falha era da função | **Corrigido** com teste |
| E | Média | Uma `imagem_url` inválida no banco derruba busca e destaques com `503` (163 ocorrências no log). Reproduzido gravando direto no banco | **Pendente** (backend). Tratar antes do item F, senão um produto antigo causa o mesmo erro |
| F | Baixa | `ImagemProduto.por_url` aceita endereço com usuário e senha, espaço, tab e alguns casos de barra invertida, que a tela recusa | **Pendente** (backend, Lote 2B) |

## CSP

Testada no Chrome contra a pilha:
- Nenhuma violação no uso normal do site, do login, do formulário de produto e da prévia de imagem.
- Foram bloqueados: script embutido, script externo, `onerror`, `fetch`, `iframe` e envio de formulário para outro site.
- O produto com textos hostis no nome, na descrição, no selo e no endereço da imagem apareceu como texto. Nada executou.

## Links externos

Todos os encontrados nas páginas públicas usam HTTPS, com destino `wa.me`, `www.google.com` ou `www.instagram.com`, e têm `target="_blank"` com `rel="noopener noreferrer"`. Os demais são `tel:`.

## Formulário de upload

| Arquivo | Navegador |
|---|---|
| SVG, HTML com extensão `.jpg`, SVG com extensão `.png`, vazio, acima de 5 MB | Recusado, sem envio |
| PNG válido com nome hostil ou extensão dupla | Nome exibido como texto; envio feito |
| PNG válido com `<script>` no fim (poliglota) | **Aceito e enviado**: a tela confere só o início do arquivo |

### Proteção no navegador e no backend

| Proteção | Navegador | Backend |
|---|---|---|
| Sessão e CSRF no upload | — | Sim: `401` sem sessão, `403` sem CSRF |
| Tipo e conteúdo do arquivo | Extensão, MIME e assinatura | **Não existe**: HTML renomeado para `.png` chega ao `501` |
| Limite de 5 MB | Sim | **Parcial**: só os 6 MB do Caddy (`413`); 5,5 MB passa |
| Regravar a imagem sem metadados | — | **Não existe** |
| Imagem só por HTTPS | Sim | Sim |
| Endereço sem credenciais e sem barra invertida | Sim | **Incompleto** (achado F) |
| Nome de categoria obrigatório | Sim | Sim (`422`) |
| Limite de tentativas de login | — | Sim: `429` a partir da 9ª, mesmo com `X-Forwarded-For` forjado |
| Encerrar a sessão | Sim | Sim: o cookie antigo recebe `401` |

Nenhum arquivo é gravado hoje, porque `POST /api/admin/imagens` responde `501`. **O upload não deve ser ligado antes de o Lote 2B validar o conteúdo no servidor.** O cookie de sessão é `HttpOnly`, `Secure` e `SameSite=Strict`, e nada da sessão fica no `localStorage` ou no `sessionStorage`.

## Verificação das correções

- `scripts/verificar-cabecalhos.sh` falhou em 17 pontos antes e passa agora, com a API e sem ela. Roda também no CI, sem a API.
- `imagem.test.ts`: três casos novos, que falhavam antes da correção.
- Vitest: 718 de 718. TypeScript e ESLint sem erros.
- E2E: 369 passaram, 0 falharam e 36 foram pulados em cada navegador (Edge, Chrome e Brave), com a API simulada.

## Limitações

- Falta repetir as duas varreduras completas na versão corrigida, com a do painel autenticada.
- As telas do painel depois do login tiveram só o teste manual do formulário de produto.
- As nove rotas `501` (produtos, imagem, histórico e alertas) não têm lógica para testar.
- O certificado foi o da CA local; TLS, DNS e o servidor de produção não foram avaliados.
- Na primeira tentativa, com o alvo chamado `caddy`, o Caddy pediu à Let's Encrypt um certificado para esse nome, e foi recusado. Só o nome "caddy" saiu da máquina. O alvo passou a ser `dogmania.internal`, com CA local.
