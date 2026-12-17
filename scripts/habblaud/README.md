# Squad do DogMania no Habblaud

Cada papel de `.agents/skills/` vira um avatar fixo na sala do DogMania no [Habblaud](https://github.com/marmottajr/habblaud). O avatar fica no escritório mesmo sem trabalhar e começa a trabalhar quando o agente principal atua naquele papel.

Nada aqui muda o Habblaud: tudo passa pela rota de agentes externos (`POST /api/external/events`).

## Uso

1. Suba o Habblaud (`npm run docker:up` na pasta dele).
2. Neste repositório, deixe rodando:

   ```powershell
   node scripts/habblaud/squad.mjs
   ```

   O script registra os papéis e renova a presença a cada 10 min (o Habblaud tira agentes externos parados há 30 min). `Ctrl+C` tira todos. Para tirar todos sem o script aberto: `node scripts/habblaud/squad.mjs --sair`.

A porta é `HABBLAUD_PORT` ou 4747.

## Quando um avatar trabalha

O hook `scripts/habblaud/hook.mjs` está ligado em `.claude/settings.json`:

| Evento no Claude Code | Efeito no avatar |
|---|---|
| Ler `.agents/skills/<papel>/SKILL.md` | O papel passa a trabalhar |
| Disparar um subagente do papel (pelo tipo, pela descrição ou pelo prompt que cita só um papel) | O papel passa a trabalhar, com a descrição da tarefa |
| `Read`, `Edit`, `Write`, `Bash` enquanto o papel trabalha | Aparecem como atividade dele |
| Fim do subagente, ou fim do turno | O papel volta a ficar ocioso |

Os subagentes do plugin `agent-skills` contam para o papel equivalente: `code-reviewer` → `code-reviewer`, `security-auditor` → `appsec-security`, `test-engineer` → `qa-sdet`, `accessibility-auditor` e `web-performance-auditor` → `product-design`.

O hook nunca bloqueia nem falha: com o Habblaud fora do ar, ele sai em silêncio.

## Limitações

- O nome do personagem é sorteado pelo Habblaud. O papel aparece no título dele. Renomeie no editor do Habblaud: o nome fica salvo.
- O subagente também aparece como avatar próprio, além do avatar do papel.
- A sala é uma só, a do DogMania.

## Testes

```powershell
node --test scripts/habblaud/hook.test.mjs
```
