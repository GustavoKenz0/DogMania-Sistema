---
id: ADR-013
title: Até 6 fotos por produto
type: adr
status: aprovado
date: 2026-12-23
roles: [tech-lead, appsec-security, product-design, qa-sdet, devops-sre]
---

# ADR-013 — Até 6 fotos por produto

**Status:** Aprovado pelo Kenzo em 23/12/2026 ("Pode, até 6 fotos"), com a mudança da RN-14, a migração do banco e a publicação no endereço da Vercel. O domínio próprio continua dependendo de outro ok.

## 1. Contexto

Cada produto tinha uma imagem, enviada com um clique em "Enviar imagem". O Kenzo pediu várias fotos por produto, envio automático ao escolher e um X em cima de cada foto para excluir.

## 2. Decisões

### 2.1 Modelo

- A foto principal continua em `imagem_url`/`imagem_chave`. As outras ficam, em ordem, na coluna nova `produtos.imagens_extras` (JSONB, lista de `{"url": …}` ou `{"chave": …}`, padrão `[]`, no máximo 5 por restrição do banco).
- Migração `0007`: só acrescenta a coluna. Todo produto existente fica igual, com a foto atual como principal. O código anterior continua funcionando com a coluna nova, então a migração roda antes da publicação. Ela também roda antes do push: o backup diário usa o script da `main`, que já lê a coluna.
- Uma tabela própria foi descartada: as fotos são sempre lidas e gravadas com o produto, na mesma transação e na mesma trava, e nenhuma consulta parte da foto. A tabela custaria uma consulta a mais por página.

### 2.2 Contrato (aditivo)

| Onde | Campo | Regra |
| --- | --- | --- |
| `ProdutoEntrada` | `imagens_extras`: até 5 itens no formato de `imagem` | o `PUT` substitui a lista inteira, e `[]` tira todas. Campo ausente mantém as atuais: uma aba do painel aberta antes da publicação não apaga fotos que não conhece |
| `ProdutoDetalhe` (página do produto) | `fotos_extras`: endereços para exibir | foto guardada inválida não aparece |
| `ProdutoAdmin` | `imagens_extras` e `fotos_extras`, na mesma ordem | foto inválida sai com endereço vazio, para o administrador ver e corrigir |

O catálogo, a home e os relacionados não mudam: só levam a foto principal.

A mesma foto duas vezes no produto é recusada (422). As regras de cada foto são as da RN-14 e do ADR-008 (chave conferida no armazenamento, endereço HTTPS validado na escrita, nada é baixado pelo servidor).

### 2.3 Painel

- Escolher uma ou mais fotos já as envia, uma por vez, para não esgotar a memória do celular nem a fila do servidor (ADR-008 2.5).
- Falha em uma foto não afeta as outras: ela mostra o motivo e "Tentar de novo".
- O X tira a foto do formulário. Fotos, ordem e exclusões só valem no produto depois de **Salvar** (RN-15).

### 2.4 Arquivos sem uso

Uma foto enviada e depois tirada, ou um formulário abandonado, deixa o arquivo no armazenamento, como já acontecia (ADR-008, seção 4). Com envio automático isso fica mais comum. Cada arquivo tem perto de 100 KB, e a limpeza segue pendente. Ela terá de olhar `imagem_chave` e `imagens_extras`.

Privacidade: a foto fica pública assim que é escolhida, e o X não apaga o arquivo. O endereço tem 128 bits aleatórios e não aparece no site se o produto não for salvo com ela. Risco aceito até a limpeza existir.

### 2.5 Cota gratuita do Blob

O plano grátis aceita 2.000 envios por mês, perto de 330 produtos com 6 fotos. Passar da cota não cobra, mas bloqueia o armazenamento por 30 dias. O limite de 60 envios por conta a cada 10 minutos continua. Quem cadastrar muitos produtos no mesmo mês deve acompanhar o uso no painel da Vercel.

**Teto da loja (decisão do Kenzo em 24/12/2026):** no máximo 1.800 envios em 31 dias, somando todas as contas. A folga de 200 cobre os envios anteriores ao teto e o uso da loja de fotos pelo painel da Vercel. A janela tem 31 dias, e não 30, para nenhum mês passar da cota. Acima disso, 429 com "Limite de fotos do mês atingido. Libera em N dias."; o site e a foto por endereço HTTPS continuam. Só conta o arquivo aceito, um instante antes de ser guardado. A contagem fica na tabela `tentativas`, fora da limpeza de 1 dia que vale para IP e e-mail.

Troca aceita: uma conta invadida pode gastar o teto e parar novos envios por até 31 dias, mas não tira do ar as fotos do site. Se a loja sair do plano grátis, o teto deve ser revisto.

### 2.6 Backup

`deploy/backup/nuvem.sh` baixa e confere também as fotos extras em uso.

## 3. Segurança (STRIDE)

- **S/E:** mesma sessão de administrador e CSRF das outras escritas.
- **T:** chave nova só entra se o arquivo existe; formato da chave validado; lista limitada a 5 no contrato, no domínio e no banco.
- **R:** o histórico registra as fotos extras no antes e no depois (RN-38).
- **I:** endereço inválido guardado nunca vai ao visitante.
- **D:** limite de envios mantido; envio em série na tela; lista limitada.
