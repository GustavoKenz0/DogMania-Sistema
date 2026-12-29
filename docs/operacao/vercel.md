# Vercel e Neon: contas, protótipo e publicação (ADR-012)

Só o Kenzo cria contas e digita senhas. **Não cadastre cartão em nenhum serviço** e não envie chaves por chat.

## 1. Neon (banco)

1. Crie a conta em [neon.com](https://neon.com), plano **Free**.
2. Crie o projeto `dogmania-prototipo`: PostgreSQL 16 ou 18 (os testes de banco passam nos dois), região **AWS South America (São Paulo)**. A região não muda depois.
3. Em *Connect*, copie os dois endereços:
   - **com** *Connection pooling* (tem `-pooler` no nome): usado pelo site;
   - **sem** *Connection pooling*: usado só pelas migrações.
4. Nos dois, troque o começo `postgresql://` por `postgresql+psycopg://`.

Na pasta do projeto, crie o arquivo `.env.prototipo` (o Git ignora) com o endereço **sem** pooler:

```
DOGMANIA_DATABASE_URL=postgresql+psycopg://...
```

## 2. Vercel (site e API)

1. Crie a conta em [vercel.com](https://vercel.com), plano **Hobby**. **Não** importe o repositório do GitHub: a publicação é pela linha de comando.
2. No terminal, na pasta do projeto, entre na conta:

```powershell
npx vercel@latest login
```

3. Crie o projeto `dogmania` vazio, sem publicar:

```powershell
npx vercel@latest link
```

4. No site da Vercel, em *dogmania → Settings → Environment Variables*, crie, para *Production* e *Preview*:

| Variável | Valor |
|---|---|
| `DOGMANIA_AMBIENTE` | `producao` |
| `DOGMANIA_DATABASE_URL` | o endereço **com** pooler, marcada como *Sensitive* |
| `DOGMANIA_URL_SITE` | `https://` + o endereço que a Vercel deu ao projeto |
| `DOGMANIA_CABECALHO_IP` | `x-forwarded-for` |

`DOGMANIA_CABECALHO_IP` só vale na Vercel, que sobrescreve esse cabeçalho. Em outra hospedagem, deixe vazia. Na Vercel, a API não sobe se ela ou `DOGMANIA_AMBIENTE` estiverem erradas.

Usar o mesmo banco em *Preview* só vale no protótipo. Antes do lançamento, *Preview* ganha um banco separado, para uma prévia nunca mexer nos dados reais.

5. Crie a loja de fotos, na pasta do projeto:

```powershell
npx --yes vercel@latest blob create-store dogmania-fotos --access public --region gru1 --environment production
```

O endereço da loja de fotos também está em `.github/workflows/backup.yml` (`URL_FOTOS`): trocar se a loja mudar. A região não muda depois. Ela só vale na próxima publicação.

## 3. Protótipo

**Primeira publicação em 22/12/2026:** <https://dogmania-ebon.vercel.app>. API, banco, cabeçalhos e limite de login funcionaram. Um IP inventado no cabeçalho não escapa do limite. No celular simulado (8 rodadas, catálogo vazio), o maior conteúdo da página inicial apareceu em 2,7 s (pior: 3,0 s). Em 23/12/2026, com um produto e a primeira foto enviada pelo painel (1.600 px, 232 KB): catálogo em 1,7 s (pior: 2,6 s) e página do produto em **3,7 s (pior: 4,4 s), acima da meta de 3 s**. Por isso as fotos novas passam a ter até 1.000 px. Com um arquivo de 114 KB no lugar da foto, a página ficou em 3,0 s (pior: 3,2 s; 7 rodadas). Com a foto reenviada pelo painel (564 × 1.000 px, 121 KB), duas séries de 8 rodadas deram 2,9 s e 3,2 s (piores: 4,5 s, com o backup rodando junto, e 3,5 s): **no limite da meta, sem folga**. Abrir antes a conexão com o servidor das fotos (`preconnect`) não teve efeito e foi retirado. O login deu 11 s nas 8 rodadas e cerca de 2 s em todas as repetições, sem causa achada: medir de novo.


Com as contas prontas, o Claude aplica as migrações, cria dados fictícios e pede o ok do Kenzo antes de publicar. O protótipo ainda não tem envio de fotos, e-mail, backup nem alertas.

**Passa se:**
- a API sobe na função (Pillow, argon2 e psycopg funcionam) e o login funciona;
- as páginas abrem em até 3 s no celular simulado, e o primeiro acesso depois de 10 minutos parado fica registrado;
- os cabeçalhos de segurança e o IP do visitante chegam certos;
- um arquivo que não existe em `/assets/` responde 404 e não fica guardado por um ano no navegador;
- o consumo medido cabe nas cotas do ADR-012, seção 3.

Se não passar, o ADR-012 volta para revisão.

## 4. Backup diário (GitHub Actions + Backblaze B2)

`.github/workflows/backup.yml` roda todo dia às 03:17 (Brasília). O GitHub pode atrasar. Ele copia o banco e as fotos em uso, cifra com restic, guarda por 30 dias e **restaura a cópia num banco descartável para conferir**. Se falhar, o GitHub avisa por e-mail. Para rodar na hora: *Actions → Backup → Run workflow*.

**Primeira cópia no Backblaze em 22/12/2026**, com a restauração conferida. Em 23/12/2026, conferida também com um produto e a foto dele.

**No Backblaze B2:** um bucket **Private** só para isto e uma *Application Key* limitada a ele, com leitura e escrita.

**No GitHub**, em *Settings → Secrets and variables → Actions*, cinco segredos:

| Segredo | Valor |
|---|---|
| `DOGMANIA_DATABASE_URL` | o endereço do `.env.prototipo` (**sem** `-pooler`) |
| `RESTIC_REPOSITORY` | `s3:https://` + *Endpoint* do bucket + `/` + nome do bucket |
| `RESTIC_PASSWORD` | senha longa, inventada só para isto |
| `BACKUP_S3_CHAVE_ID` | *keyID* |
| `BACKUP_S3_CHAVE_SECRETA` | *applicationKey* (aparece uma vez só) |

**Guarde a `RESTIC_PASSWORD` também fora do GitHub.** O GitHub não a mostra de novo e, sem ela, nenhuma cópia abre.

O GitHub desliga agendamentos de repositório público após 60 dias sem commit. Ele avisa antes por e-mail: basta religar em *Actions*.

A volta para um servidor próprio usa a mesma cópia: [restauracao.md](restauracao.md), com PostgreSQL 18. Falta o roteiro para devolver a cópia ao Neon e as fotos ao Vercel Blob.

## 5. Domínio

Ligado em 29/12/2026, com o ok do Kenzo. `https://dogmaniamaringa.com.br` é o endereço oficial; o `www` leva a ele (308) e `dogmania-ebon.vercel.app` continua funcionando.

No Registro.br, a zona está no modo avançado, com os servidores de lá (não trocar). Entradas:

| Tipo | Nome | Valor |
|---|---|---|
| `A` | (vazio) | `216.198.79.1` |
| `CNAME` | `www` | `cc66423ab757c9bb.vercel-dns-017.com` |
| `TXT` | (vazio) | `v=spf1 -all` |

`DOGMANIA_URL_SITE` aponta para o domínio. A Vercel renova o certificado sozinha.

O `TXT` declara que nenhum servidor envia e-mail pelo domínio (contra e-mail falso). Quando o e-mail pelo Resend for configurado, troque o valor pelo SPF que ele indicar; não crie um segundo SPF.
