#!/usr/bin/env bash
# Backup diário da loja na Vercel (RNF-24, ADR-012), chamado por .github/workflows/backup.yml:
#
#   1. baixa do Vercel Blob as fotos em uso;
#   2. copia banco e fotos com o mesmo dogmania-backup do Compose, cifrados com restic;
#   3. restaura a cópia num PostgreSQL descartável e confere produtos, contas e fotos.
#
# O repositório é público, e o registro da execução também: nada de endereço do banco nem de
# chave na saída. Variáveis: DOGMANIA_DATABASE_URL (endereço direto do Neon, sem -pooler),
# RESTIC_REPOSITORY, RESTIC_PASSWORD, BACKUP_S3_CHAVE_ID, BACKUP_S3_CHAVE_SECRETA, URL_FOTOS.
set -euo pipefail

# Chaves das fotos em uso: a principal e as extras de cada produto (ADR-013). O union tira repetidas.
CHAVES="select chave from (select imagem_chave as chave from produtos union select e->>'chave' from produtos, jsonb_array_elements(imagens_extras) e) f where chave is not null"

POSTGRES_IMAGEM="postgres:18-alpine@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5"
PASTA=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d)
ENSAIO="dogmania-ensaio-$$"

log() { echo "nuvem: $*"; }

limpar() {
	docker rm -f -v "$ENSAIO" >/dev/null 2>&1 || true
	docker network rm "$ENSAIO" >/dev/null 2>&1 || true
	docker volume rm -f "$ENSAIO-fotos" "$ENSAIO-restauradas" >/dev/null 2>&1 || true
	rm -rf "${T:?}"
}
trap limpar EXIT

# Colar um segredo no GitHub pode trazer espaço ou quebra de linha junto; nenhum valor daqui tem.
for nome in DOGMANIA_DATABASE_URL RESTIC_REPOSITORY RESTIC_PASSWORD BACKUP_S3_CHAVE_ID BACKUP_S3_CHAVE_SECRETA; do
	valor="${!nome:-}"
	printf -v "$nome" '%s' "${valor//[[:space:]]/}"
done
for nome in DOGMANIA_DATABASE_URL RESTIC_REPOSITORY RESTIC_PASSWORD URL_FOTOS; do
	[ -n "${!nome:-}" ] || { log "falta a variável $nome"; exit 1; }
done
case "$DOGMANIA_DATABASE_URL" in *-pooler*) log "use o endereço direto do Neon, sem -pooler"; exit 1 ;; esac

# postgresql+psycopg://usuario:senha@servidor/banco?opcoes
semesquema="${DOGMANIA_DATABASE_URL#*://}"
credencial="${semesquema%%@*}"
destino="${semesquema#*@}"
caminho="${destino#*/}"
if [ -n "${GITHUB_ACTIONS:-}" ]; then # o GitHub só esconde o segredo inteiro, não as partes dele
	echo "::add-mask::${destino%%/*}"
	echo "::add-mask::${credencial%%:*}"
	echo "::add-mask::${credencial#*:}"
fi
umask 077
cat >"$T/origem.env" <<EOF
PGHOST=${destino%%/*}
PGUSER=${credencial%%:*}
PGPASSWORD=${credencial#*:}
PGDATABASE=${caminho%%\?*}
PGSSLMODE=require
PGCHANNELBINDING=require
PGCONNECT_TIMEOUT=30
EOF
cat >"$T/restic.env" <<EOF
RESTIC_REPOSITORY=$RESTIC_REPOSITORY
RESTIC_PASSWORD=$RESTIC_PASSWORD
AWS_ACCESS_KEY_ID=${BACKUP_S3_CHAVE_ID:-}
AWS_SECRET_ACCESS_KEY=${BACKUP_S3_CHAVE_SECRETA:-}
EOF
senha_ensaio=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
cat >"$T/ensaio.env" <<EOF
POSTGRES_PASSWORD=$senha_ensaio
PGPASSWORD=$senha_ensaio
PGHOST=$ENSAIO
PGUSER=postgres
PGDATABASE=dogmania
POSTGRES_DB=dogmania
CONFIRMAR_RESTAURACAO=sim
EOF

(cd "$PASTA" && docker build -q --build-arg "POSTGRES_IMAGEM=$POSTGRES_IMAGEM" -t dogmania-backup:nuvem . >/dev/null)
# Só para o ensaio local: um repositório restic numa pasta do computador.
extra=()
[ -z "${VOLUME_RESTIC:-}" ] || extra=(-v "$VOLUME_RESTIC:/repositorio")
rodar() { docker run --rm "${extra[@]}" "$@"; }

tentar() { # a conexão com o Neon às vezes cai no meio; repetir é seguro nas consultas
	for _ in 1 2; do
		if "$@"; then return 0; fi
		sleep 5
	done
	"$@"
}

contagem() { # $1 arquivo de ambiente  [opções do docker]
	local ambiente=$1
	shift
	rodar --env-file "$ambiente" "$@" --entrypoint psql dogmania-backup:nuvem -X -qAt -F ' ' \
		-c "select (select count(*) from produtos), (select count(*) from contas_admin), (select count(*) from ($CHAVES) c)"
}

log "fotos em uso"
docker volume create "$ENSAIO-fotos" >/dev/null
# shellcheck disable=SC2016 # as variáveis são do contêiner
tentar rodar --env-file "$T/origem.env" -e "URL_FOTOS=${URL_FOTOS%/}" -e "CHAVES=$CHAVES" -v "$ENSAIO-fotos:/srv/imagens" \
	--entrypoint sh dogmania-backup:nuvem -euc '
	psql -X -qAt -v ON_ERROR_STOP=1 -c "$CHAVES" >/tmp/chaves
	while read -r chave; do
		case "$chave" in *..* | /*) echo "chave inválida" >&2; exit 1 ;; esac
		mkdir -p "/srv/imagens/$(dirname "$chave")"
		wget -q -T 30 -O "/srv/imagens/$chave" "$URL_FOTOS/$chave" || { echo "não baixou uma foto em uso" >&2; exit 1; }
	done </tmp/chaves'

log "cópia"
rodar --env-file "$T/origem.env" --env-file "$T/restic.env" -v "$ENSAIO-fotos:/srv/imagens" dogmania-backup:nuvem agora
antes=$(tentar contagem "$T/origem.env")

log "ensaio de restauração"
docker network create "$ENSAIO" >/dev/null
docker volume create "$ENSAIO-restauradas" >/dev/null
docker run -d --name "$ENSAIO" --network "$ENSAIO" --env-file "$T/ensaio.env" "$POSTGRES_IMAGEM" >/dev/null
for _ in $(seq 60); do
	docker exec "$ENSAIO" pg_isready -q -h 127.0.0.1 -U postgres -d dogmania && break
	sleep 1
done
rodar --network "$ENSAIO" --env-file "$T/restic.env" --env-file "$T/ensaio.env" \
	-v "$ENSAIO-restauradas:/srv/imagens" dogmania-backup:nuvem restaurar latest
depois=$(contagem "$T/ensaio.env" --network "$ENSAIO")
fotos=$(rodar -v "$ENSAIO-restauradas:/srv/imagens" --entrypoint sh dogmania-backup:nuvem -c 'find /srv/imagens -type f -size +0 | wc -l' | tr -d ' ')

if [ "$antes" != "$depois" ] || [ "$fotos" != "${antes##* }" ]; then
	log "FALHA: o restaurado não confere (produtos contas fotos: $antes x $depois, $fotos arquivos)"
	exit 1
fi
log "ok: restauração conferida (produtos contas fotos: $depois)"
