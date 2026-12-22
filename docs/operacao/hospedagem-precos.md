# Hospedagem: comparação de preços (RN-43, ADR-010)

**Data da consulta:** 21/12/2026, nas páginas oficiais de cada provedor. Preços mudam: confira de novo antes de contratar.
**Necessidade da loja:** Docker Compose com PostgreSQL, API, worker, backup e Caddy. Cabe em 2 vCPU, 4 GB de memória e 40 GB de disco. Banco e imagens somam poucos GB.

⚠ = a página oficial recusou a leitura automática (403) ou veio vazia; o valor veio do índice de busca do próprio domínio. Confira no navegador.

## 1. VPS

| Provedor e plano | vCPU / memória / disco | Preço por mês | Brasil? | Observações | Fonte |
|---|---|---|---|---|---|
| **Magalu Cloud BV 2-4-40** | 2 / 4 GB / 40 GB | R$ 102,99 | Sim (SE1, NE1) | Impostos incluídos, cobrança por segundo, sem fidelidade. Sem SLA na página. | docs.magalu.cloud (preços de máquinas virtuais) |
| Magalu Cloud BV 2-2-40 | 2 / 2 GB / 40 GB | R$ 79,99 | Sim | Memória justa para o PostgreSQL e o build. | idem |
| Hostinger KVM 2 | 2 / 8 GB / 100 GB | R$ 43,99 | Sim (cidade não informada) | Exige 24 meses pagos antes; renova a R$ 77,99. Sem SLA na página. | hostinger.com/br/servidor-vps |
| Hostinger KVM 1 | 1 / 4 GB / 50 GB | R$ 29,99 | Sim | Renova a R$ 59,99. | idem |
| AWS Lightsail 4 GB | 2 / 4 GB / 80 GB | US$ 24 | Sim (São Paulo) | Em dólar; metade da franquia de tráfego em São Paulo. | aws.amazon.com/lightsail/pricing |
| Vultr Regular ⚠ | 2 / 4 GB / 80 GB | US$ 20 | Sim (São Paulo) | Em dólar. | vultr.com/pricing |
| Hetzner CPX22 | 2 / 4 GB / 80 GB | € 16,99 | Não | Europa e EUA; latência maior para Maringá. SLA 99,9%. | hetzner.com/cloud |
| DigitalOcean Basic | 2 / 4 GB / 80 GB | US$ 24 | Não | | digitalocean.com/pricing/droplets |
| Contabo Cloud VPS 4 | 4 / 8 GB / 100 GB | € 5,76 | Não | Preço dos primeiros 24 meses. | contabo.com/en/vps |

**Recomendação:** Magalu Cloud BV 2-4-40. Fica no Brasil (menor latência e LGPD mais simples), cobra em reais e não prende a contrato. Alternativa mais barata: Hostinger KVM 2, se o Kenzo aceitar pagar 24 meses adiantados e a falta de SLA publicado.

**Meta de 99,5% (RNF-22):** nenhuma das opções no Brasil publica SLA na página de preços. Se a hospedagem escolhida não sustentar a meta, a RNF-22 manda rever a meta antes de anunciar disponibilidade contínua.

## 2. E-mail transacional (alertas e recuperação de senha)

| Provedor | Grátis | Pago | SMTP | Fonte |
|---|---|---|---|---|
| **Resend** | 3.000 por mês e 100 por dia | Pro US$ 20 (50 mil) | Sim | resend.com/pricing |
| Amazon SES | Só créditos de conta nova | US$ 0,10 por 1.000 | Sim (sair do sandbox) | aws.amazon.com/ses/pricing |
| Mailgun | 100 por dia | Basic US$ 15 (10 mil) | Sim | mailgun.com/pricing |
| SMTP2GO | 1.000 por mês | Starter US$ 10 (10 mil) | Sim | smtp2go.com/pricing |
| Postmark | 100 por mês | Basic US$ 15 (10 mil) | Sim | postmarkapp.com/pricing |
| Brevo ⚠ | 300 por dia | cerca de US$ 9 (5 mil) | Sim; exige SPF e DKIM | brevo.com |

**Recomendação:** Resend no plano grátis. A loja manda poucos e-mails por mês (alertas e recuperação de senha). Plano B: Amazon SES.

## 3. Armazenamento do backup (compatível com S3, fora da VPS)

| Provedor | Preço | Grátis | Mínimos | Fonte |
|---|---|---|---|---|
| **Backblaze B2** | US$ 6,95 por TB/mês | 10 GB | Nenhum | backblaze.com/cloud-storage/pricing |
| Cloudflare R2 | US$ 0,015 por GB/mês (US$ 0,0185 para contas novas a partir de 01/01/2027) | 10 GB | Nenhum na classe Standard | developers.cloudflare.com/r2/pricing |
| Magalu Object Storage | R$ 0,10 por GiB/mês; saída R$ 0,10 por GiB | — | Duração mínima não informada | docs.magalu.cloud |
| Hetzner Object Storage | € 6,49 fixo (1 TB) | — | Só Alemanha e Finlândia | hetzner.com/storage/object-storage |
| Wasabi | US$ 7,99 por TB/mês | — | 1 TB e 90 dias por objeto: **inadequado** | wasabi.com/pricing |
| AWS S3 sa-east-1 | Não verificado (página só no simulador) | — | — | — |

**Recomendação:** Backblaze B2. Com 30 dias de cópias deduplicadas pelo restic, a loja fica dentro dos 10 GB grátis por muito tempo. Plano B: Magalu Object Storage (dados no Brasil, poucos reais por mês), mas **em outra conta ou região que a VPS**, para que um problema na conta não leve o sistema e as cópias juntos.

## 4. Monitor externo (a cada minuto, RNF-22)

| Serviço | Grátis | 1 minuto | Fonte |
|---|---|---|---|
| **HetrixTools** ⚠ | 15 monitores a cada 1 minuto, 4 locais | Sim, no grátis (login a cada 90 dias) | hetrixtools.com/pricing/uptime-monitor |
| UptimeRobot | 50 monitores a cada 5 minutos | Solo US$ 10 por mês | uptimerobot.com/pricing |
| Better Stack | 10 monitores a cada 3 minutos | Pago | betterstack.com/pricing |
| StatusCake | 10 monitores a cada 5 minutos | Superior R$ 69,99 por mês | statuscake.com/pricing |

**Recomendação:** HetrixTools grátis, o único grátis com 1 minuto. Confirmar no cadastro que o aviso por e-mail está no plano grátis. Plano B: UptimeRobot Solo (US$ 10 por mês).

## 5. Custo mensal estimado da recomendação

| Item | Custo |
|---|---|
| VPS Magalu BV 2-4-40 | R$ 102,99 |
| E-mail Resend | grátis |
| Backup Backblaze B2 (até 10 GB) | grátis |
| Monitor HetrixTools | grátis |
| Domínio .com.br (Registro.br, anual) | não pesquisado nesta tarefa |
| **Total por mês** | **cerca de R$ 103** |

## 6. Não verificado

- Preço do S3 em São Paulo (sa-east-1).
- Páginas da Vultr e da HetrixTools (403) e da Brevo (vazia): valores do índice de busca.
- SLA da Lightsail (página 404), da Hostinger e da Magalu (não aparece nas páginas de preço).
- Cidade do data center da Hostinger no Brasil.
- Aviso por e-mail nos planos grátis da UptimeRobot e da StatusCake.
- Duração mínima de armazenamento na Magalu.
