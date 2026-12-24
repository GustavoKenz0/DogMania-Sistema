---
id: ADR-008
title: Cadastro, edição e imagens de produto no servidor
type: adr
status: aprovado
date: 2026-12-19
roles: [tech-lead, appsec-security, senior-development, qa-sdet, devops-sre]
---

# ADR-008 — Cadastro, edição e imagens de produto no servidor

**Status:** Aprovado pelo Kenzo em 19/12/2026, junto com o plano da T-05 (backend do Lote 2B).
**Papéis:** `tech-lead` (contrato e portas), `appsec-security` (upload), `senior-development`, `qa-sdet`, `devops-sre` (volume)

> Alterado pelo [ADR-013](ADR-013-varias-fotos-por-produto.md) (23/12/2026): até 6 fotos por produto, com envio automático no painel.

## 1. Contexto

O contrato v0 (ADR-002) já tinha as rotas de cadastro, consulta, edição e envio de imagem, mas faltavam decisões para implementá-las:

- o que o site mostra quando o banco guarda um endereço de imagem inválido. Um único produto assim derrubava a busca e os destaques com 503;
- como garantir um só produto em envios simultâneos com a mesma chave;
- como confirmar que a chave de imagem recebida existe;
- como limitar envios (RNF-14).

## 2. Decisões

### 2.1 Imagem inválida já guardada

Decisão do Kenzo: **o produto continua à venda, sem foto.**

- A validação completa do endereço vale na **escrita**. A leitura do banco não revalida a imagem, então um registro antigo não derruba a página.
- Na leitura, `imagem_url` sai como texto vazio. O endereço ruim não vai ao navegador do visitante, e a tela mostra "Imagem indisponível". Cada ocorrência gera um aviso no log com o id do produto.
- No painel, `imagem` traz o valor guardado, para o administrador ver o que precisa corrigir. Salvar exige uma imagem válida (RN-05, RN-14).

### 2.2 Endereço de imagem aceito na escrita

HTTPS completo, até 2.048 caracteres, sem usuário, senha, barra invertida, caractere de controle ou espaço no domínio. O servidor continua sem baixar o endereço (ADR-001).

### 2.3 Idempotência do cadastro

- A chave é gravada na linha do produto, com restrição de unicidade. Um erro desfaz a transação, e por isso 422, 409, 403 e 5xx não prendem a chave.
- O `INSERT` usa `ON CONFLICT (chave_idempotencia) DO NOTHING`. De dois envios simultâneos, o segundo espera o primeiro confirmar, não insere, e devolve o mesmo produto com 201, sem um segundo registro de auditoria.
- A mesma chave com outros dados devolve o produto já criado. A tela compara e abre a edição (US-F09, B2).

### 2.4 Edição

- A linha do produto é travada (`FOR NO KEY UPDATE`) antes da leitura. Cada gravação registra o "antes" verdadeiro, e vale a última confirmada (RN-45).
- `subcategoria_id` nulo mantém a subcategoria antiga. Escolher uma subcategoria ou trocar a categoria limpa a antiga.
- O `PUT` substitui o produto inteiro, inclusive `disponibilidade`, cujo padrão no contrato é `a_venda`. Quem chama precisa enviar o estado atual.

### 2.5 Envio de imagem

- O arquivo é lido até 5 MB + 1 byte. Acima de 5 × 1024 × 1024 bytes, 413.
- O Pillow abre só JPEG, PNG e WebP, pelo conteúdo. Extensão e `Content-Type` não contam.
- Antes de decodificar, são recusados (422): JPEG com mais de 50 milhões de pixels, PNG ou WebP com mais de 25 milhões (não decodificam reduzido e ocupam mais memória) e JPEG com mais de 100 varreduras, que prenderia a CPU por minutos.
- Uma imagem é processada por vez e até 4 esperam, no máximo 5 segundos. Com a fila cheia ou o prazo vencido, 503. Sem isso, quem espera ocuparia as threads que atendem o site público.
- A imagem é girada conforme o EXIF, reduzida para caber em 1.000 × 1.000 pixels (eram 1.600 até 23/12/2026: na Vercel, a foto de 232 KB levava a página do produto a 3,7 s, acima da meta da RNF-05) e regravada em WebP sem EXIF, XMP, ICC nem dados extras. De uma animação fica o primeiro quadro. O original nunca é guardado.
- A chave é gerada no servidor: `produtos/<32 hexadecimais>.webp`. O arquivo é escrito num temporário e renomeado, então nunca aparece pela metade.
- Limite: 60 envios por conta a cada 10 minutos. Acima disso, 429 com `Retry-After`.

### 2.6 Portas

| Porta | Mudança |
| --- | --- |
| `ProdutoRepositoryPort` | `adicionar` devolve `False` quando a chave já criou um produto; novo `obter_para_edicao`, que trava a linha |
| `ArmazenamentoImagemPort` | novo `existe(chave)`; cadastro e edição recusam (422) uma chave nova sem arquivo; a foto que o produto já tem não é conferida de novo |
| `ProcessadorImagemPort` | nova; regrava a imagem. O Pillow fica só no adaptador |

### 2.7 Contrato

Mudanças aditivas no OpenAPI v0: 429 em `POST /api/admin/imagens` e a descrição de `imagem_url` (pode vir vazio). Nenhum campo mudou de tipo.

As mensagens de 422 geradas pelo Pydantic passam a sair em português, pelo tipo do erro. O formato `Erro` é o mesmo.

### 2.8 Configuração

- `DOGMANIA_DIRETORIO_IMAGENS` diz onde guardar os arquivos. No Compose é `/srv/imagens`, o mesmo volume que o Caddy lê em modo somente leitura.
- Com banco e sem essa variável, o envio responde 503 e a tela oferece o endereço HTTPS (RF-ADM-10). O resto funciona.

## 3. Segurança (STRIDE do envio)

| Ameaça | Tratamento |
| --- | --- |
| Spoofing | Sessão conferida no servidor e CSRF |
| Tampering | Conteúdo conferido e regravado; chave gerada no servidor; caminho sempre dentro do diretório de imagens |
| Repudiation | Auditoria do produto registra a imagem antes e depois; o log registra cada envio |
| Information disclosure | Metadados removidos (inclusive a localização da foto); mensagens sem detalhe interno |
| Denial of service | 6 MB no Caddy, 5 MB na API, limite de pixels e de varreduras, um processamento por vez, fila curta com prazo e limite por conta |
| Elevation of privilege | Arquivo servido como `image/webp` com `nosniff`; a API roda sem root |

## 4. Consequências e débitos

- **Imagens sem uso** (enviada e nunca salva, ou trocada na edição) ficam no volume. A limpeza fica para o Lote 3. Ela precisa comparar com todos os produtos, porque dois produtos podem usar a mesma chave, e respeitar um prazo, porque um formulário pode estar aberto.
- **Espaço em disco:** dentro do limite de envios, uma conta pode gravar até cerca de 14 GB por dia. Se o volume dividir o disco com o PostgreSQL, o banco pode parar de gravar. Definir a cota do volume e o alerta de disco no Lote 3.
- **Memória:** definir `mem_limit` da API no Lote 3, acima do pico medido (US-F13), ao escolher a VPS.
- **Exclusão (T-06):** apagar o produto apaga também a chave de idempotência. Um reenvio tardio da mesma tentativa criaria o produto de novo. Avaliado na T-06 (20/12/2026), ainda sem decisão: o caso exige que a resposta do cadastro se perca, que alguém exclua o produto em outra aba e que o mesmo formulário reenvie depois. Duas saídas: aceitar o risco, sem mudança; ou guardar as chaves usadas numa tabela própria com prazo, o que pede migração e novo ADR. Pergunta P-03 ao Kenzo no [quadro](../../coordenacao.md).
- **Foto após a exclusão (T-06):** o arquivo continua no volume e no endereço público, porque outro produto pode usar a mesma chave. A limpeza das imagens sem uso (item acima) também cobre esse caso.
- **Remover a subcategoria antiga sem escolher outra** (RN-11) continua sem forma no contrato. Precisa de outro ADR.
- O corpo do envio é recebido antes da checagem de sessão, por causa da ordem do FastAPI. O limite de 6 MB do Caddy contém o risco.
- O limite de envios fica na memória da API e vale por instância, como o do login (ADR-003).
- Fotos com perfil de cor diferente de sRGB podem ficar um pouco menos saturadas, porque o perfil é descartado.
