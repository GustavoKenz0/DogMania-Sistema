---
id: ADR-012
title: Hospedagem na Vercel, sem VPS
type: adr
status: aprovado
date: 2026-12-22
roles: [tech-lead, devops-sre, appsec-security]
---

# ADR-012 — Hospedagem na Vercel, sem VPS

**Status:** Aprovado pelo Kenzo em 22/12/2026, com D-1, D-2 e D-3 (seção 6). Troca as partes de hospedagem, worker e backup das [ADR-001](ADR-001-stack-e-arquitetura.md), [ADR-008](ADR-008-cadastro-e-imagens.md), [ADR-009](ADR-009-historico-e-expurgo.md) e [ADR-010](ADR-010-alertas-backup-e-hospedagem.md).

## 1. Contexto

Em 22/12/2026 o Kenzo decidiu hospedar na Vercel, no plano grátis (Hobby), sem VPS por enquanto. No mesmo dia, pediu custo zero de hospedagem e comprou o domínio **`dogmaniamaringa.com.br`**, que será o endereço da loja. O único gasto é a renovação do domínio.

**Risco aceito pelo Kenzo:** os termos da Vercel (seção 4) limitam o Hobby a "personal or non-commercial use". A Dogmania é uma loja, então a conta pode ser suspensa. A conta e a publicação são do Kenzo. O desenho abaixo funciona igual no plano Pro (US$ 20 por mês), que permite uso comercial.

O sistema atual supõe uma máquina sempre ligada: disco para as fotos, worker contínuo e backup em contêiner. Na Vercel, o código só roda durante um pedido, não há disco permanente e o agendamento grátis é de uma vez por dia.

## 2. Decisão

| Peça | Hoje (Docker Compose) | Proposta |
|---|---|---|
| Site (React) | Caddy | arquivos estáticos na Vercel |
| API (FastAPI) | contêiner | uma função Python 3.13 na Vercel, no mesmo domínio, em `/api` |
| PostgreSQL | contêiner | **Neon Free**, região São Paulo (`aws-sa-east-1`) |
| Fotos | volume servido pelo Caddy | **Vercel Blob** (1 GB e 10 GB de tráfego por mês, sem cobrança ao passar) |
| Expurgo de 14 dias (RN-38) | worker, a cada hora | agendamento diário da Vercel |
| Backup diário (RN-42) | contêiner com restic | GitHub Actions diário: `pg_dump` + restic cifrado para o **Backblaze B2** (10 GB grátis) |
| Alertas (RN-40) | worker, a cada minuto | monitor externo para o site (1 minuto) + verificação do banco e do backup a cada hora |
| E-mail | SMTP (Resend) | **Resend** grátis (3 mil por mês, 100 por dia), enviando por `dogmaniamaringa.com.br`, com SPF e DKIM no DNS. O código já usa SMTP |
| HTTPS e cabeçalhos | Caddy | Vercel, com a mesma CSP no `vercel.json` |

**Por que Neon e não Supabase:** o Supabase pausa projetos grátis após 1 semana com pouca atividade e a loja sairia do ar até alguém reativá-la. O Neon declara que não pausa por inatividade. Ele também tem `unaccent` e `pg_trgm`, que a busca usa, e não pede cartão.

**Por que Vercel Blob e não Cloudflare R2:** o R2 é maior e o domínio próprio já existe, mas ele cobra ao passar da cota, o que contraria o custo zero. O Blob nunca cobra. Em troca:

- ao passar da cota, o acesso fica bloqueado por 30 dias e **as fotos somem do site**. Com fotos de cerca de 40 KB, como as do teste de carga, 10 GB dão por volta de 20 mil aberturas do catálogo por mês. A foto será gravada em tamanho menor que hoje para caber nisso;
- uma suspensão da conta da Vercel leva as fotos junto. Por isso elas entram no backup diário.

Se o Kenzo aceitar um serviço que pode cobrar ao passar de 10 GB, o R2 volta a ser a melhor opção.

### Caminho de volta

O `docker-compose.yml` continua funcionando e testado no CI. As diferenças ficam em adaptadores novos atrás das portas que já existem (ADR-001). Se a Vercel suspender a conta, o sistema volta para uma VPS com o banco restaurado do backup.

## 3. Limites dos planos grátis

Consultados em 22/12/2026 nas páginas oficiais. Mudam sem aviso.

| Serviço | Limite por mês | Ao passar |
|---|---|---|
| Vercel Hobby | 1 milhão de execuções; 4 h de CPU; 360 GB-hora de memória; 100 GB de tráfego | na maioria dos casos, espera de 30 dias |
| Vercel, por pedido | 4,5 MB no corpo; 300 s | erro no pedido |
| Neon Free | 1 GB de dados; 100 CU-hora; 5 GB de tráfego | **banco suspenso até o mês seguinte: a loja sai do ar** |
| Vercel Blob | 1 GB; 10 GB de tráfego; 2 mil gravações | fotos bloqueadas por 30 dias |
| Backblaze B2 | 10 GB | sem cartão cadastrado não há como cobrar (a confirmar) |

**CPU da Vercel, estimativa:** no teste de carga de 22/12/2026 a API gastou cerca de 14 ms de CPU por pedido. Com cerca de 25 pedidos por visita, 4 h dão por volta de 40 mil visitas por mês. É outra máquina, então precisa ser medido lá.

**CU-hora do Neon, o limite mais apertado:** o banco dorme após 5 minutos parado. Se a menor máquina for de 0,25 CU (a confirmar), 100 CU-hora dão cerca de 400 horas acordado, ou 13 horas por dia. Consequências:

- **Nenhum monitor pode consultar o banco a cada minuto.** Isso o manteria acordado o mês inteiro (cerca de 180 CU-hora). O monitor externo confere só a página estática; o banco é conferido de hora em hora.
- O catálogo aberto se atualiza a cada 60 s (RF-COM-04) e também mantém o banco acordado. Guardar as leituras em cache pouparia o banco, mas a RN-19 exige que Sem estoque saia do site na hora. Por isso **não há cache do catálogo**; se o protótipo mostrar que a cota não basta, a escolha volta ao Kenzo.

## 4. O que muda no código

- **Banco:** nada muda no código. A função usa o endereço com `-pooler` do Neon e mantém o pool atual com `pool_pre_ping`, como o guia do Neon indica; o sistema só usa `SET LOCAL` e travas de transação, que o pooler aceita. Migrações pelo endereço direto, disparadas à mão.
- **Fotos:** adaptador novo de `ArmazenamentoImagemPort` para o Vercel Blob, com o SDK oficial `vercel-blob`. Liga sozinho quando existe `BLOB_STORE_ID` ou `BLOB_READ_WRITE_TOKEN`, que a Vercel cria. A tela reduz no navegador as fotos acima de 4 MB para 1.600 px antes de enviar, e o limite de 5 MB da RN-14 continua valendo para quem usa.
- **Worker:** o laço contínuo vira duas rotas internas (expurgo e verificação), protegidas por segredo (`CRON_SECRET`) e seguras para repetir. O desenho dos alertas está em aberto (abaixo).
- **IP do visitante:** o limite de tentativas de login usa o IP. Na Vercel ele vem em `X-Forwarded-For`, que ela sobrescreve para impedir falsificação. O cabeçalho só é lido quando `DOGMANIA_CABECALHO_IP` está definida. Errar aqui bloqueia todos os clientes juntos ou deixa burlar o limite.
- **Alertas (a definir antes da etapa 3):** o código atual não serve para rodar de hora em hora. Ele exige duas falhas seguidas e zera a conta a cada processo novo, então o aviso de banco fora do ar poderia nunca sair. Faltam: o que dispara a verificação (o agendamento grátis da Vercel é só diário), onde guardar o estado fora do banco para não repetir e-mails (RN-40), duas tentativas dentro da mesma verificação, validade maior que 1 hora no painel e um aviso quando a própria verificação parar.
- **Limite de tentativas:** a Vercel pode abrir várias instâncias, e na memória cada uma contaria do zero. A contagem passou para o banco (tabela `tentativas`), como o ADR-003 já previa. A tabela guarda só um resumo do IP e do e-mail, por até 1 dia. Pedidos simultâneos ainda podem passar um pouco do limite.
- **Expurgo (RN-38):** uma vez por dia, um registro pode ficar guardado até 1 dia além dos 14. A consulta já não o mostra (ADR-009).
- **Publicação:** pela linha de comando da Vercel. O repositório não é ligado a ela e o `vercel.json` desliga a publicação por push, para manter a regra "nunca deploy em produção sem o ok do Kenzo".
- **Contrato OpenAPI público:** sem mudança prevista.

## 5. Riscos

| Risco | Efeito | Tratamento |
|---|---|---|
| Suspensão por uso comercial | loja fora do ar | aceito pelo Kenzo; caminho de volta na seção 2 |
| Primeiro acesso depois de um tempo parado (função e banco dormindo) | pode passar dos 3 s da RN-42 | medir no protótipo, antes do resto |
| Cota do Neon esgotada | loja fora do ar até o mês seguinte | regras da seção 3 e aviso por e-mail perto do limite |
| Nenhum dos serviços grátis promete 99,5% | meta da RN-42 sem garantia | decisão D-2 |
| Agendamentos do GitHub podem atrasar ou parar em repositório sem atividade | backup não roda | a verificação de hora em hora acusa backup velho; o aviso de que ela mesma parou faz parte do desenho dos alertas (seção 4) |
| Segredos em mais lugares (Vercel, GitHub, Neon, Backblaze, Resend) | mais superfície de ataque | uma chave por serviço, só com a permissão necessária; o bucket do backup tem chave própria |
| Domínio vencido ou conta do Registro.br invadida | site e e-mail fora do ar, ou nas mãos de outra pessoa | verificação em duas etapas no Registro.br e renovação em dia |

## 6. Decisões do Kenzo (aprovadas em 22/12/2026)

- **D-1 (RN-40):** queda do site avisada em cerca de 1 minuto, mas falha do banco ou do backup em até 1 hora. Hoje as duas são de 1 minuto.
- **D-2 (RN-42):** manter os 3 s e os 99,5% como objetivo, sem garantia enquanto os planos forem grátis.
- **D-3 (RN-43):** trocar "hospedagem prevista é uma VPS" por "Vercel, sem VPS por enquanto".

## 7. Plano

1. **Protótipo:** site e API na Vercel, com Neon e dados fictícios. Mede o primeiro acesso, as páginas e o consumo das cotas. **Se não passar, paramos aqui** e o ADR volta para revisão.
2. Fotos no Vercel Blob e redução no navegador.
3. Desenho dos alertas, expurgo e verificação de hora em hora.
4. Backup pelo GitHub Actions e ensaio de restauração.
5. Segurança: limite de tentativas no banco, cabeçalhos, IP do visitante, segredos, banco separado para as prévias, nova varredura ZAP.
6. Teste de carga menor, dentro das cotas e dos termos dos serviços, e publicação com o ok do Kenzo.

O Kenzo cria as contas (Vercel, Neon, Backblaze, Resend, monitor externo), sem cadastrar cartão em nenhuma. Serviço que exigir cartão é trocado.

## 8. Não confirmado

- São Paulo no plano grátis do Neon: a página lista a região, sem separar por plano. Na Vercel, `gru1` está na lista e o Hobby permite uma região.
- Termos do Neon para uso comercial no plano grátis: nenhuma restrição achada na página de termos, mas o contrato principal, que é outro documento, não foi lido.
- Se o Backblaze B2 grátis pede cartão; se o domínio já responde no DNS.
- Se Pillow, argon2 e psycopg funcionam na função da Vercel. O protótipo responde. Se não funcionarem, a Vercel também aceita um serviço por `Dockerfile`, e o da API já existe.
- "Services", o recurso da Vercel para site e API no mesmo domínio, está em beta.

## 9. Fontes

- Vercel: [termos](https://vercel.com/legal/terms), [Hobby](https://vercel.com/docs/plans/hobby), [limites das funções](https://vercel.com/docs/functions/limitations), [agendamento](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Python](https://vercel.com/docs/functions/runtimes/python), [Services](https://vercel.com/docs/services), [Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing)
- Neon: [planos](https://neon.com/docs/introduction/plans), [regiões](https://neon.com/docs/introduction/regions), [extensões](https://neon.com/docs/extensions/pg-extensions)
- Supabase: [preços](https://supabase.com/pricing)
- Cloudflare: [R2](https://developers.cloudflare.com/r2/pricing/)
