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

A região não muda depois. Ela só vale na próxima publicação.

## 3. Protótipo

**Primeira publicação em 22/12/2026:** <https://dogmania-ebon.vercel.app>. API, banco, cabeçalhos e limite de login funcionaram. Um IP inventado no cabeçalho não escapa do limite. No celular simulado (8 rodadas, catálogo vazio), o maior conteúdo da página apareceu em 2,7 s na inicial (pior: 3,0 s) e 1,4 s no catálogo (pior: 2,5 s). O login deu 11 s nas 8 rodadas e cerca de 2 s em todas as repetições, sem causa achada: medir de novo.


Com as contas prontas, o Claude aplica as migrações, cria dados fictícios e pede o ok do Kenzo antes de publicar. O protótipo ainda não tem envio de fotos, e-mail, backup nem alertas.

**Passa se:**
- a API sobe na função (Pillow, argon2 e psycopg funcionam) e o login funciona;
- as páginas abrem em até 3 s no celular simulado, e o primeiro acesso depois de 10 minutos parado fica registrado;
- os cabeçalhos de segurança e o IP do visitante chegam certos;
- um arquivo que não existe em `/assets/` responde 404 e não fica guardado por um ano no navegador;
- o consumo medido cabe nas cotas do ADR-012, seção 3.

Se não passar, o ADR-012 volta para revisão.

## 4. Domínio

`dogmaniamaringa.com.br` só é ligado na publicação de verdade, depois das etapas 2 a 5 do ADR-012. Até lá, não mude o DNS no Registro.br.
