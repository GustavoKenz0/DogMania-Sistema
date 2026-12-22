#!/bin/sh
# Backup e restauração da Dogmania (RNF-24, RNF-25, ADR-010).
#
#   dogmania-backup laco        serviço do Compose: um backup por dia, a partir de BACKUP_HORA
#   dogmania-backup agora       um backup na hora (ensaio, ou antes de publicar uma versão)
#   dogmania-backup copias      lista as cópias guardadas
#   dogmania-backup restaurar [copia]
#                               TROCA o banco e as imagens atuais pelos da cópia (padrão: a
#                               mais recente). O banco só é trocado depois de restaurado
#                               inteiro; o antigo fica como <banco>_anterior. Exige
#                               CONFIRMAR_RESTAURACAO=sim e a API, o worker e o backup
#                               parados. Roteiro: docs/operacao/restauracao.md
#
# Cada backup grava o resultado em execucoes_backup; o monitor do worker avisa se falhar ou
# atrasar mais de 26 horas (RN-40). O detalhe gravado é curto e não traz endereço nem chave.
set -eu

TRABALHO=/tmp/dogmania-backup
HORA="${BACKUP_HORA:-0330}"
RETENCAO="${BACKUP_RETENCAO:-30d}"

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') backup: $*"; }

configurado() {
	[ -n "${RESTIC_REPOSITORY:-}" ] && [ -n "${RESTIC_PASSWORD:-}" ]
}

registrar() { # $1 sucesso (true/false)  $2 detalhe  $3 início (UTC)
	for _ in 1 2 3; do
		if gravar_resultado "$@"; then return 0; fi
		sleep 5
	done
	log "não foi possível registrar o resultado no banco"
	return 1
}

gravar_resultado() {
	printf '%s\n' "insert into execucoes_backup (iniciado_em, terminado_em, sucesso, detalhe) values (:'inicio', now(), :'sucesso', :'detalhe');" |
		psql -X -q -v ON_ERROR_STOP=1 -v inicio="$3" -v sucesso="$1" -v detalhe="$2" >/dev/null
}

falhou() { # $1 detalhe  $2 início
	log "FALHA: $1"
	registrar false "$1" "$2" || true
	rm -rf "$TRABALHO"
	return 1
}

# Traduz o erro do restic sem repetir o texto dele, que pode trazer endereço ou chave.
motivo_do_restic() { # $1 arquivo com a saída de erro
	if grep -qiE 'malformed access key|InvalidAccessKeyId|access key id you provided|key.*is not valid' "$1"; then
		echo "o ID da chave (BACKUP_S3_CHAVE_ID) não é aceito"
	elif grep -qi 'signature' "$1"; then
		echo "o segredo da chave (BACKUP_S3_CHAVE_SECRETA) não confere com o ID"
	elif grep -qiE 'access denied|not entitled|unauthorized|forbidden' "$1"; then
		echo "a chave não tem acesso a esse bucket (nome do bucket ou permissão da chave)"
	elif grep -qiE 'bucket name|bucket.*(not exist|invalid)|NoSuchBucket|invalid bucket' "$1"; then
		echo "o nome do bucket em RESTIC_REPOSITORY está errado ou faltando"
	elif grep -qiE 'no such host|lookup |dial tcp|tls:|x509|certificate|invalid (endpoint|url)|endpoint' "$1"; then
		echo "o endereço (endpoint) em RESTIC_REPOSITORY está errado"
	elif grep -qiE 'wrong password|no key found' "$1"; then
		echo "a RESTIC_PASSWORD não é a que criou as cópias"
	elif grep -qiE 'invalid backend|parsing repository' "$1"; then
		echo "RESTIC_REPOSITORY precisa ter a forma s3:https://ENDPOINT/NOME-DO-BUCKET"
	else
		echo "motivo não reconhecido"
	fi
}

fazer_backup() {
	inicio=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
	if ! configurado; then
		falhou "backup não configurado (repositório ou senha ausentes)" "$inicio"
		return 1
	fi
	rm -rf "$TRABALHO"
	mkdir -p "$TRABALHO"
	chmod 0700 "$TRABALHO"
	log "início"
	pg_dump -Fc -f "$TRABALHO/dogmania.dump" || { falhou "pg_dump falhou" "$inicio"; return 1; }
	# Sem o limite, o restic insiste por 15 minutos com o armazenamento fora do ar.
	codigo=0
	timeout 60 restic cat config >/dev/null 2>"$TRABALHO/erro" || codigo=$?
	if [ "$codigo" -eq 10 ]; then # 10 = o bucket responde, mas ainda não há repositório
		timeout 60 restic init >/dev/null || { falhou "criação do repositório de cópias falhou" "$inicio"; return 1; }
		log "repositório criado"
	elif [ "$codigo" -ne 0 ]; then
		falhou "repositório de cópias inacessível: $(motivo_do_restic "$TRABALHO/erro")" "$inicio"
		return 1
	fi
	# Só remove travas velhas, de um backup interrompido.
	restic unlock --quiet || true
	restic backup --quiet --host dogmania --tag diario "$TRABALHO/dogmania.dump" /srv/imagens ||
		{ falhou "envio da cópia falhou" "$inicio"; return 1; }
	restic forget --quiet --host dogmania --tag diario --keep-within "$RETENCAO" --prune ||
		{ falhou "limpeza das cópias antigas falhou" "$inicio"; return 1; }
	restic check --quiet || { falhou "verificação da cópia falhou" "$inicio"; return 1; }
	rm -rf "$TRABALHO"
	registrar true "ok" "$inicio" || return 1
	log "concluído"
}

dormir() { # em segundo plano, para o SIGTERM do Docker parar na hora
	sleep "$1" &
	wait $!
}

laco() {
	trap 'exit 0' TERM INT
	case "$HORA" in
	[01][0-9][0-5][0-9] | 2[0-3][0-5][0-9]) ;;
	*)
		log "BACKUP_HORA inválida: use HHMM, por exemplo 0330"
		exit 1
		;;
	esac
	if ! configurado; then
		log "RESTIC_REPOSITORY ou RESTIC_PASSWORD ausentes: backup desligado (o monitor vai avisar)"
	fi
	feito=""
	while :; do
		hoje=$(date '+%F')
		if [ "$feito" != "$hoje" ] && [ "$(date '+%H%M')" -ge "$HORA" ]; then
			if fazer_backup; then
				feito="$hoje"
			else
				log "nova tentativa em 1 hora"
				dormir 3600
				continue
			fi
		fi
		dormir 60
	done
}

restaurar() {
	copia="${1:-latest}"
	if [ "$copia" != latest ] && ! echo "$copia" | grep -Eq '^[0-9a-f]{8,64}$'; then
		echo "cópia inválida: use \"latest\" ou o ID mostrado por \"copias\"" >&2
		exit 2
	fi
	if [ "${CONFIRMAR_RESTAURACAO:-}" != "sim" ]; then
		echo "A restauração TROCA o banco e as imagens atuais. Pare a API, o worker e o backup e rode"
		echo "de novo com CONFIRMAR_RESTAURACAO=sim. Roteiro: docs/operacao/restauracao.md"
		exit 2
	fi
	banco="${PGDATABASE:?defina PGDATABASE}"
	conexoes=$(psql -X -qAt -d postgres -v banco="$banco" <<-'SQL'
		select count(*) from pg_stat_activity where datname = :'banco';
	SQL
	)
	if [ "$conexoes" != 0 ]; then
		log "há $conexoes conexões no banco $banco: pare a API, o worker e o backup antes"
		exit 1
	fi
	destino=/tmp/dogmania-restauracao
	rm -rf "$destino"
	mkdir -p "$destino"
	chmod 0700 "$destino"
	log "baixando a cópia $copia"
	restic restore "$copia" --host dogmania --target "$destino"
	dump="$destino$TRABALHO/dogmania.dump"
	[ -s "$dump" ] || { log "a cópia não tem o banco"; exit 1; }
	log "restaurando num banco à parte"
	psql -X -q -v ON_ERROR_STOP=1 -d postgres -v novo="${banco}_restaurando" <<-'SQL'
		drop database if exists :"novo";
		create database :"novo";
	SQL
	# --no-acl: a cópia do Neon traz permissões de papéis que só existem lá (ADR-012).
	pg_restore --no-owner --no-acl --exit-on-error -d "${banco}_restaurando" "$dump"
	log "preparando as imagens"
	rm -rf /srv/imagens/.restaurando
	mkdir /srv/imagens/.restaurando
	if [ -d "$destino/srv/imagens" ]; then
		cp -a "$destino/srv/imagens/." /srv/imagens/.restaurando/
	fi
	log "trocando o banco $banco (o atual fica como ${banco}_anterior)"
	psql -X -q -v ON_ERROR_STOP=1 -d postgres -v banco="$banco" \
		-v novo="${banco}_restaurando" -v anterior="${banco}_anterior" <<-'SQL'
		drop database if exists :"anterior";
		begin;
		alter database :"banco" rename to :"anterior";
		alter database :"novo" rename to :"banco";
		commit;
	SQL
	log "trocando as imagens"
	find /srv/imagens -mindepth 1 -maxdepth 1 ! -name .restaurando -exec rm -rf {} +
	find /srv/imagens/.restaurando -mindepth 1 -maxdepth 1 -exec mv {} /srv/imagens/ \;
	rmdir /srv/imagens/.restaurando
	# Mesmo dono do usuário da API (uid 10001, backend/Dockerfile).
	chown -R 10001:10001 /srv/imagens
	rm -rf "$destino"
	produtos=$(psql -X -qAt -c "select count(*) from produtos")
	imagens=$(find /srv/imagens -type f | wc -l)
	log "restaurado: $produtos produtos, $imagens imagens"
}

case "${1:-laco}" in
laco) laco ;;
agora) fazer_backup ;;
copias) restic snapshots --host dogmania ;;
restaurar)
	shift
	restaurar "$@"
	;;
*)
	echo "uso: dogmania-backup laco|agora|copias|restaurar [copia]" >&2
	exit 2
	;;
esac
