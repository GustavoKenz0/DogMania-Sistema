---
id: US-F13
title: "Imagem e prévia"
epic: "[[backlog]]"
type: user-story
status: in_progress
priority: high
lote: "2B"
regras: ["RN-05", "RN-14", "RN-39", "RN-44"]
requisitos: ["RF-ADM-09", "RF-ADM-10", "RNF-13", "RNF-14", "RNF-15", "RNF-27"]
tags: [produto, imagem, upload, seguranca]
ports: ["[[ArmazenamentoImagemPort]]"]
classes: ["[[ImagemProduto]]"]
tables: ["[[produtos]]"]
tests: ["[[imagem.test.ts]]", "[[produtosApi.test.ts]]", "[[TelaProduto.test.tsx]]", "[[produto-formulario.spec.ts]]", "[[test_valores.py]]"]
---

# US-F13 — Imagem e prévia

**Como** administrador da Dogmania, **quero** enviar até 6 fotos JPG, PNG ou WebP de até 5 MB cada, ou indicar endereços HTTPS, e conferir a prévia antes de salvar, **para** que todo produto tenha imagens representativas e seguras (RN-14, RF-ADM-09, RF-ADM-10).

**Situação (20/12/2026):** frontend e backend prontos (T-05, ADR-008). Upload de arquivo é o ponto de maior risco do sistema: a tela filtra o que pode, mas **quem decide é o servidor** (conteúdo verificado e regravado em WebP com Pillow, ADR-001).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Escolher várias fotos já envia (RF-ADM-10, ADR-013)
  Quando seleciono "a.png", "b.png" e "c.png" de uma vez
  Então cada uma vai sozinha por POST /api/admin/imagens (multipart, campo "arquivo") com X-CSRF-Token,
    uma por vez, com prévia e progresso, sem botão de envio
  E só depois do 201 a foto passa a contar: a primeira em "imagem", as outras em "imagens_extras"

Cenário: Excluir e trocar a principal (ADR-013)
  Quando clico no X em cima da foto 2 e em "Tornar principal" na foto 3
  Então a foto 2 some, a 3 vira a primeira, e o produto só muda quando eu salvo

Cenário: Visitante vê as fotos (ADR-013)
  Dado um produto À venda com 3 fotos
  Então o catálogo e a home mostram só a principal
  E a página do produto mostra a principal e 3 miniaturas, pedidas depois dela; tocar troca a foto grande

Cenário: Endereço HTTPS com prévia (RF-ADM-09)
  Quando informo "https://cdn.exemplo.com/a.jpg" e clico em "Adicionar endereço" (ou Enter)
  Então a prévia aparece (sem enviar o endereço do painel ao site da imagem: referrerpolicy no-referrer)
  E o produto usa {"tipo": "url", "url": ...}; o servidor não baixa a URL (ADR-001, contra SSRF)
```

### Alternativo
```gherkin
Cenário: Excluir durante o envio
  Quando clico no X de uma foto que está sendo enviada ou espera na fila
  Então ela some, o envio dela é cancelado e as outras seguem

Cenário: Edição mantém a imagem atual
  Dado um produto com imagem enviada antes
  Quando abro a edição e não mexo na imagem
  Então a prévia mostra imagem_url e o corpo leva a mesma {"tipo": "arquivo", "chave"}

Cenário: Armazenamento desligado ou falha (RF-ADM-10)
  Quando o envio falha (501, 503, rede)
  Então a tela informa o problema e oferece usar um endereço HTTPS, sem perder os outros campos
```

### Exceção
```gherkin
Cenário: Tipo ou tamanho inválido na tela (RN-14)
  Quando escolho um GIF, SVG, PDF, um arquivo vazio, um arquivo de 5 MB + 1 byte,
    ou um "foto.png" cujo conteúdo não começa com a assinatura de PNG/JPEG/WebP
  Então a tela recusa com a mensagem no campo e não envia nada

Cenário: Nome de um formato, conteúdo de outro (RN-14)
  Quando escolho um "racao.jpg" ou "racao.png" que por dentro é WebP, como muitos sites entregam
  Então a tela aceita, porque o conteúdo é de um formato aceito, e o servidor regrava em WebP

Cenário: Servidor recusa
  Quando o servidor responde 413 ou 422
  Então a tela mostra "O arquivo passa de 5 MB." ou a mensagem do servidor no campo da imagem

Cenário: Endereço inseguro
  Quando informo "http://...", "data:image/png;base64,...", "javascript:alert(1)", "//cdn/x.jpg"
    ou mais de 2.048 caracteres
  Então a tela recusa, não mostra prévia e não envia o endereço

Cenário: Salvar sem foto confirmada (RN-05)
  Quando não há foto, um envio não terminou, uma foto falhou ou esqueci um endereço digitado, e clico em salvar
  Então o erro diz o que fazer no campo das fotos e nada é gravado

Cenário: Mais de 6 fotos ou foto repetida (RN-14, ADR-013)
  Quando escolho 8 arquivos
  Então 6 são enviados e a tela avisa que 2 ficaram de fora
  E o servidor recusa (422, campo "imagens_extras") a sétima foto e a mesma foto duas vezes

Cenário: Uma foto falha (ADR-013)
  Quando o envio de uma foto falha
  Então só ela mostra o motivo e "Tentar de novo"; as outras seguem

Cenário: Teto de fotos do mês (RN-14, ADR-013 2.5)
  Dado que a loja já enviou 1.800 fotos nos últimos 31 dias, somando as contas
  Quando escolho mais uma
  Então ela não é guardada e mostra "Limite de fotos do mês atingido. Libera em N dias."
  E um arquivo recusado (vazio ou inválido) não gasta o teto

Cenário: Sessão perdida no envio (RN-44)
  Quando POST /api/admin/imagens recebe 401
  Então o painel volta ao login
```

### Caos
```gherkin
Cenário: Prévia do endereço não carrega (RF-ADM-09)
  Então a tela diz "A prévia não carregou. Confira o endereço." sem quebrar o formulário

Cenário: Arquivo malicioso com extensão trocada
  Quando um HTML, SVG com script ou executável chega renomeado como .png
  Então o servidor recusa pelo conteúdo (Pillow), regrava os aceitos em WebP sem metadados
    e nunca serve o arquivo original

Cenário: Imagens grandes ou repetidas
  Quando a tela gera a prévia local
  Então a prévia é um data: (permitido pela CSP img-src 'self' https: data:), descartada ao trocar de arquivo
```

> **23/12/2026 ([ADR-013](../../architecture/adrs/ADR-013-varias-fotos-por-produto.md)):** até 6 fotos, envio automático e X para excluir, pedidos pelo Kenzo. Os laudos abaixo anteriores a essa data descrevem a tela de uma foto só, com o botão "Enviar imagem".

## Definition of Ready
- [x] RN-14 (JPG/PNG/WebP até 5 MB ou HTTPS), RF-ADM-09/10; contrato: `POST /api/admin/imagens` multipart `arquivo` → `ImagemEnviada {chave, url}` (201), 413, 422; `ImagemPorUrl.url` até 2.048; `ImagemPorArquivo.chave` até 255
- [x] Sem texto alternativo no contrato: a prévia usa um texto fixo ("Prévia da imagem do produto"); o texto alternativo no catálogo continua sendo o nome do produto (Lote 1B)
- [x] `appsec-security` (STRIDE do upload, lado da tela): **S** — envio só com sessão e CSRF; **T** — a tela confere tipo declarado, extensão e assinatura (bytes iniciais), tamanho > 0 e ≤ 5 MB, mas o servidor revalida pelo conteúdo e regrava; **R** — auditoria registra a imagem do produto (servidor); **I** — prévia por endereço sem Referer; nenhuma URL fora de https: ou caminho da própria loja vira `src`; **D** — 5 MB na tela e 6 MB no Caddy (ADR-002); **E** — sem execução: o arquivo nunca é inserido como HTML, só como `img` com `data:` gerado de tipo validado
- [x] CSP do Caddy (`img-src 'self' https: data:`) não permite `blob:`: por isso a prévia local usa `data:` (FileReader) e não `URL.createObjectURL`

## Definition of Done
- [x] Testes escritos antes (vermelho confirmado) e agora verdes
- [x] Autorrevisão `code-reviewer` + `appsec-security` + WCAG AA
- [x] Backend: `POST /api/admin/imagens` com Pillow, regravação em WebP, chave segura, 413/422 e limite de envios (429)
- [ ] Revisão independente e laudo final do `quality-auditor`

## Laudo parcial (autorrevisão do frontend, 16/12/2026)

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | `imagem.test.ts`, `produtosApi.test.ts` e os cenários de imagem de `TelaProduto.test.tsx` falharam antes da implementação |
| Vitest, lint, typecheck | Verdes (ver US-F09) |
| E2E `produto-formulario.spec.ts` | Envio de arquivo com prévia `data:` antes do envio, multipart com CSRF, GIF recusado na tela; verdes nos 3 aparelhos |
| `appsec-security` | Tipo declarado + extensão + assinatura + tamanho na tela; `src` de prévia só `https:`, caminho da loja ou `data:` gerado de arquivo validado; prévia externa com `referrerpolicy="no-referrer"`; envio cancelado ao trocar/remover o arquivo ou sair da tela; nenhum conteúdo do arquivo vira HTML |

**Pendências para o backend (fase seguinte):** validar pelo conteúdo com Pillow (não pela extensão nem pelo `Content-Type`), recusar vazio, > 5 MB (413, mesmo limite de 5 × 1024 × 1024 bytes) e formato inválido (422 com `campos[0].campo = "arquivo"`), regravar em WebP sem metadados, gerar a chave no servidor (padrão `_CHAVE_SEGURA` de `valores.py`), servir só a versão regravada com `X-Content-Type-Options: nosniff`, e limitar a taxa de envio (RNF-14). Chaves enviadas e nunca usadas por um produto ficam órfãs: definir a limpeza.

## Revisão independente (`code-reviewer`, 16/12/2026): reprovado por 3 bloqueantes, corrigidos (B3 pelo 2A)

- **B1** preço com zero à esquerda virava milhar ("0.500" → 500,00): o primeiro grupo de milhar agora começa de 1 a 9; "0.500", "0.001" e "000.001" são recusados (3 casas), e a ajuda do campo mostra o valor interpretado ("Será salvo como R$ 199.999,00").
- **B2** reenvio com dados alterados depois de resultado incerto: a mesma chave devolve o produto antigo. A tela compara o produto devolvido com o enviado (nome, preço, categoria, subcategoria, selo, imagem e disponibilidade) e, se divergir, abre a edição dele com "O produto já tinha sido cadastrado na tentativa anterior com outros dados; confira e salve.", sem anunciar sucesso.
- **B3** aviso de sucesso que o painel não mostrava: corrigido pelo agente 2A em `PainelAdmin.tsx`.
- ADR-007 (decisão do `tech-lead`): endereço com usuário, senha ou barra invertida é recusado na tela e será recusado no servidor. Sugestões aplicadas: prévia por endereço depois de 500 ms sem digitar ou ao sair do campo; MIME vazio, `image/jpg` e `image/pjpeg` decididos pela extensão mais a assinatura; tempo máximo de envio (2 min) com mensagem própria; só 201 confirma o envio.

## Varredura OWASP ZAP (18/12/2026)

A prévia recusa endereço com tab ou quebra de linha. O upload **não pode ser ligado** antes da validação do conteúdo no servidor: um PNG com `<script>` no fim passa pela tela, e o backend ainda não confere o arquivo. Detalhes em [varredura-zap-2026-12-18.md](../varredura-zap-2026-12-18.md). **Resolvido em 20/12/2026 (T-05):** o servidor confere o conteúdo e regrava só os pixels; veja o laudo abaixo.

## Laudo do backend (T-05, 20/12/2026)

| Critério | Evidência |
| --- | --- |
| Montagem: com diretório grava em disco; com banco e sem diretório, 503 | `TestMontagem` |
| Recusa HTML, SVG, executável, GIF, BMP, assinatura falsa e arquivo cortado | `test_imagens_adaptadores.py` |
| Regrava em WebP sem EXIF, XMP, ICC nem lixo no fim; corrige a rotação | `test_remove_metadados_e_lixo_no_fim`, `test_aplica_a_rotacao_do_exif` |
| Bomba de pixels (PNG acima de 25 milhões, JPEG acima de 50 milhões), 5 MB (413) e limite de 60 envios em 10 minutos (429) | `test_bomba_de_pixels_e_recusada_antes_de_decodificar`, `test_jpeg_acima_de_50_milhoes_de_pixels`, `test_limites_aprovados`, `TestImagens` |
| JPEG com mais de 100 varreduras recusado; a fila aceita 1 processamento e 4 esperas de até 5 s | `test_limite_de_varreduras_e_exato`, `test_fila_cheia_recusa_na_hora_e_a_espera_tem_prazo` |
| 45 envios forjados ao mesmo tempo não atrasam o site (0,01 s) | Prova manual da auditoria de segurança, 20/12/2026 (script fora do repositório) |
| Arquivo servido como `image/webp` com `nosniff` | Prova manual em pilha Docker descartável, 20/12/2026: `curl -I /imagens/produtos/<chave>.webp` respondeu `Content-Type: image/webp` e `X-Content-Type-Options: nosniff` |
| API sem root grava num volume antigo, vazio, criado pelo root | Prova manual em pilha Docker descartável, 20/12/2026: `id -u` deu 10001 e a gravação em `/srv/imagens` funcionou. Volume já com arquivos de root não foi testado |
| Imagem antiga inválida não derruba o catálogo | `test_imagem_invalida_guardada_nao_derruba_o_catalogo` |

Pico de memória no pior caso: cerca de 450 MB (WebP com transparência, 25 milhões de pixels), uma imagem por vez. Considerar ao escolher a VPS e definir `mem_limit` (Lote 3). A limpeza de imagens sem uso fica para o Lote 3 (ADR-008 §4).

## Laudo: até 6 fotos (ADR-013, 23/12/2026): aprovado

| Verificação | Evidência |
| --- | --- |
| Envio automático, fila, X, principal, limite de 6, falha isolada, salvar ou sair durante a conferência | `TelaProduto.test.tsx` (seção "fotos do produto"), `estadoFormulario.test.ts`, `produto-formulario.spec.ts` |
| Regra no servidor: até 6, repetida recusada, aba antiga não apaga as extras | `test_fotos_do_produto.py`, `test_api_produtos_admin.py` (`TestVariasFotos`) |
| Banco: ordem, foto por arquivo, limite, código anterior com a coluna nova, item estranho | `test_produtos_sql.py` |
| Backup: a consulta do próprio `nuvem.sh` devolve principal e extras, sem repetir | `test_extra_por_arquivo_e_lista_de_fotos_do_backup` |
| Página do produto: miniaturas depois da principal, troca, principal que falha | `PaginaProduto.test.tsx`, `catalogo.spec.ts` |
| Acessibilidade e telas | axe sem violações no formulário e na página do produto, no celular, tablet e computador; X com 44 px. Conferência visual achou a caixa das fotos passando do cartão no celular: corrigida e com teste |
| Suítes | Backend: 740 de unidade e contrato, 107 no PostgreSQL 18. Frontend: 741 no Vitest. E2E completo no Chrome: 372; repetidos os 48 dos arquivos alterados depois dos últimos ajustes |
| Revisão, segurança e testes | Três revisões independentes, sem bloqueante. Corrigidos: aba antiga, miniaturas fora da tela no notebook, foco no X, conferência dos arquivos, aviso que não saía, item estranho no banco, `referrerPolicy` |

**Teto da loja (24/12/2026):** aprovado em revisão independente. `test_teto_do_mes_soma_todas_as_contas`, `test_arquivo_recusado_nao_gasta_o_teto`, `test_envio_que_falha_ao_guardar_conta_no_teto`, `test_teto_do_mes_diz_quando_libera` e, no PostgreSQL, `test_teto_mensal_sobrevive_a_limpeza_diaria` e `test_envio_de_foto_com_o_banco_conta_no_teto`. Envios simultâneos podem passar um pouco do teto; a folga de 200 cobre.

Fica aberto: limpeza de arquivos sem uso (também por privacidade), consultas ao Blob com a linha do produto travada (até 6, aceitável neste volume).
