#!/usr/bin/env bash
# Ensaio de restauração (RNF-25): backup, perda total do banco e das imagens, restauração e
# conferência, numa pilha descartável (projeto "dogmania-ensaio"). Não lê o .env e não toca nos
# volumes de outro projeto. Repetir antes do lançamento e a cada trimestre; registrar o
# resultado em docs/operacao/ensaios/.
#
#   bash scripts/ensaio-restauracao.sh
set -euo pipefail
cd "$(dirname "$0")/.."

P=dogmania-ensaio
# Variáveis do shell vencem o --env-file: sem isto, credenciais reais exportadas levariam o ensaio
# ao repositório de produção.
unset POSTGRES_PASSWORD PORTA_HTTP SITE_ADDRESS BACKUP_HORA RESTIC_REPOSITORY RESTIC_PASSWORD \
	BACKUP_S3_CHAVE_ID BACKUP_S3_CHAVE_SECRETA "${!DOGMANIA_@}"
TMP=$(mktemp -d)
# No Git Bash do Windows o docker.exe precisa do caminho no formato C:/...
ENV_FILE=$(cygpath -m "$TMP/ensaio.env" 2>/dev/null || echo "$TMP/ensaio.env")
segredo() { od -An -N16 -tx1 /dev/urandom | tr -d ' \n'; }
cat >"$TMP/ensaio.env" <<EOF
POSTGRES_PASSWORD=$(segredo)
RESTIC_REPOSITORY=s3:http://s3:8333/dogmania-backup
RESTIC_PASSWORD=$(segredo)
BACKUP_S3_CHAVE_ID=ensaio
BACKUP_S3_CHAVE_SECRETA=$(segredo)
PORTA_HTTP=127.0.0.1:18080
EOF
c() {
	MSYS_NO_PATHCONV=1 docker compose -p "$P" --env-file "$ENV_FILE" \
		-f docker-compose.yml -f deploy/backup/ensaio/docker-compose.ensaio.yml "$@"
}
limpar() {
	c down -v --remove-orphans >/dev/null 2>&1 || true
	rm -rf "$TMP"
}
trap limpar EXIT
sql() { c exec -T postgres psql -X -qAt -U dogmania -d dogmania -c "$1"; }
etapa() { echo; echo "== $(date '+%H:%M:%S') $*"; }
esperar_evento() { # o monitor confere a cada minuto
	for _ in $(seq 1 45); do
		if [ "$(sql "select count(*) from eventos_alerta where componente = 'backup' and tipo = '$1'")" = 1 ]; then
			echo "evento de $1 do backup registrado"
			return 0
		fi
		sleep 2
	done
	echo "ERRO: sem evento de $1 do backup"
	return 1
}
retrato() {
	sql "select 'categorias', count(*) from categorias union all
	     select 'subcategorias', count(*) from subcategorias union all
	     select 'produtos', count(*) from produtos union all
	     select 'auditoria', count(*) from registros_auditoria union all
	     select 'contas', count(*) from contas_admin union all
	     select 'soma_precos', coalesce(sum(preco), 0) from produtos"
	c run --rm -T --no-deps --entrypoint sh backup -c \
		'cd /srv/imagens && find . -type f | sort | xargs -r sha256sum'
}

etapa "Subindo a pilha descartável"
c build --quiet
c up -d --wait postgres s3
# Como na vida real, o bucket é criado antes e o repositório, no primeiro backup.
for _ in $(seq 1 20); do
	echo "s3.bucket.create -name dogmania-backup" | c exec -T s3 weed shell >/dev/null 2>&1 || true
	if echo "s3.bucket.list" | c exec -T s3 weed shell 2>/dev/null | grep -q dogmania-backup; then break; fi
	sleep 2
done
# O serviço "backup" não sobe: aqui só rodam "agora" e "restaurar".
c up -d --wait api worker caddy

etapa "Semeando dados de teste (20 produtos, 20 imagens, auditoria)"
sql "insert into produtos (id, nome, descricao, preco, categoria_id, imagem_chave, disponibilidade,
       criado_em, atualizado_em)
     select gen_random_uuid(), 'Produto de ensaio ' || n, 'Descrição de ensaio.', 10 + n,
       (select id from categorias order by nome limit 1), 'produtos/ensaio-' || n || '.webp',
       'a_venda', now(), now()
     from generate_series(1, 20) n" >/dev/null
sql "insert into registros_auditoria (id, ocorrido_em, conta_id, conta_papel, acao, tipo_item,
       item_id, item_nome, antes, depois)
     select gen_random_uuid(), now(), gen_random_uuid(), 'ADMIN', 'criacao', 'produto', id, nome,
       null, '{\"ensaio\": true}'::jsonb from produtos" >/dev/null
c run --rm -T --no-deps --entrypoint sh backup -c \
	'mkdir -p /srv/imagens/produtos && for n in $(seq 1 20); do head -c 50000 /dev/urandom > /srv/imagens/produtos/ensaio-$n.webp; done; chown -R 10001:10001 /srv/imagens'
retrato >"$TMP/antes.txt"
cat "$TMP/antes.txt" | head -6

etapa "Backup"
inicio=$(date +%s)
c run --rm -T backup agora
echo "backup em $(($(date +%s) - inicio)) s"
sql "select sucesso, detalhe from execucoes_backup order by iniciado_em desc limit 1"

etapa "Desastre: apagando o banco e as imagens"
c down
docker volume rm "${P}_dados_postgres" "${P}_imagens" >/dev/null
c up -d --wait postgres s3

etapa "Restauração recusada com a API no ar"
c up -d --wait api
curl -fsS http://127.0.0.1:18080/ >/dev/null 2>&1 || true
c exec -T api python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/ready')"
if c run --rm -T --no-deps -e CONFIRMAR_RESTAURACAO=sim backup restaurar latest; then
	echo "ERRO: restaurou com a API conectada"
	exit 1
fi
c stop api

etapa "Restauração"
inicio=$(date +%s)
c run --rm -T -e CONFIRMAR_RESTAURACAO=sim backup restaurar latest
echo "restauração em $(($(date +%s) - inicio)) s"
c up -d --wait api worker caddy

etapa "Conferência"
retrato >"$TMP/depois.txt"
if diff "$TMP/antes.txt" "$TMP/depois.txt"; then
	echo "IGUAL: contagens, soma dos preços e sha256 das 20 imagens"
else
	echo "DIFERENTE (acima)"
	exit 1
fi
curl -fsS http://127.0.0.1:18080/health/ready && echo
curl -fsS -o /dev/null -w 'imagem restaurada pelo site: HTTP %{http_code}\n' \
	http://127.0.0.1:18080/imagens/produtos/ensaio-1.webp

etapa "Monitor depois da restauração"
sql "select componente, em_falha, verificado_em from situacoes_monitor order by componente"

etapa "Falha de backup vira alerta"
c stop s3 >/dev/null
# --no-deps: sem ele o Compose religa o s3.
c run --rm -T --no-deps backup agora && exit 1
esperar_evento falha
c start s3 >/dev/null
sleep 5
c run --rm -T --no-deps backup agora
esperar_evento recuperacao
sql "select ocorrido_em, tipo, componente, descricao from eventos_alerta order by ocorrido_em"

etapa "Fim: a pilha descartável será apagada"
