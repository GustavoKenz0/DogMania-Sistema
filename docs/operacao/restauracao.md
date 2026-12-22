# Roteiro de restauração (RNF-25, ADR-010)

Volta o banco e as imagens de uma cópia do restic. Metas: serviço de volta em até 8 horas e perda de no máximo 24 horas de alterações.

**A restauração troca o banco e as imagens atuais.** O que mudou depois da cópia deixa de aparecer no site. O banco só é trocado depois de restaurado inteiro, e o antigo fica guardado como `dogmania_anterior`. As imagens antigas **não** ficam guardadas.

`$C` é o Compose de produção, como em [publicacao.md](publicacao.md):

```sh
C="docker compose -f docker-compose.yml -f deploy/producao/docker-compose.producao.yml"
```

## 1. Antes

1. Ter à mão a `RESTIC_PASSWORD` (cofre, fora da VPS) e a chave do bucket. **VPS nova:** seguir as seções 1.2 e 1.4 de `publicacao.md`, com a **mesma** `RESTIC_PASSWORD` e o mesmo `RESTIC_REPOSITORY`; depois `$C up -d --build --wait postgres`.
2. Ver as cópias e escolher (a coluna ID; sem ID, vale a mais recente):
   ```sh
   $C run --rm --no-deps backup copias
   ```
3. Se o banco atual ainda responde, guardar o estado dele antes: `$C run --rm --no-deps backup agora`. Nesse caso, anotar o ID escolhido no passo 2: a mais recente passa a ser esta.

## 2. Restaurar

1. Parar tudo o que usa o banco e o site:
   ```sh
   $C stop caddy api worker backup
   ```
2. Restaurar (trocar `latest` pelo ID, se for o caso):
   ```sh
   $C run --rm --no-deps -e CONFIRMAR_RESTAURACAO=sim backup restaurar latest
   ```
   O comando se recusa a rodar se ainda houver conexões no banco. Se falhar antes de "trocando o banco", nada mudou: corrigir a causa e repetir.
3. Subir de novo: `$C up -d --wait`. O `migrar` aplica as migrações que a cópia ainda não tinha.

## 3. Conferir

1. A última linha do comando mostra o número de produtos e de imagens: confere com o esperado?
2. `curl -fsS https://<domínio>/health/ready`.
3. Abrir a página inicial, um produto com foto e o painel (entrar com uma conta).
4. Tela **Alertas**: "Normal" em até 2 minutos. O histórico de alertas também volta ao da cópia.
5. Fazer uma cópia nova: `$C run --rm --no-deps backup agora`.
6. Registrar data, motivo, cópia usada e tempo total em `docs/coordenacao.md`.

Com tudo conferido, o banco antigo pode ser apagado. **Não tem volta:**

```sh
$C exec postgres psql -U dogmania -d postgres -c 'drop database dogmania_anterior'
```

## 4. Desfazer a troca do banco

Se a cópia era a errada e `dogmania_anterior` ainda existe, com os serviços parados:

```sh
$C exec postgres psql -U dogmania -d postgres \
  -c 'alter database dogmania rename to dogmania_descartar' \
  -c 'alter database dogmania_anterior rename to dogmania'
```

As imagens vêm da cópia certa: restaurar pelo ID dela, ou aceitar que produtos novos fiquem sem foto.

## 5. Ensaio

`bash scripts/ensaio-restauracao.sh`, numa máquina com Docker: sobe uma pilha descartável, faz o backup, apaga o banco e as imagens, restaura e compara. Não lê o `.env` nem toca em outra pilha. Rodar antes do lançamento e a cada trimestre; registrar em [ensaios/](ensaios/).

O ensaio local prova o procedimento e os scripts. **Falta** ensaiar com o bucket e a VPS reais, antes do lançamento.
