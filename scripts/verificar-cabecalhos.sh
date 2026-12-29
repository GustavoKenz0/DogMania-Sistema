#!/usr/bin/env bash
# Confere no Caddy em execução os cabeçalhos de segurança e de cache, inclusive nas respostas de erro.
# Uso: scripts/verificar-cabecalhos.sh [URL]   (padrão: http://localhost:8080; funciona com a API fora do ar)
set -uo pipefail
url="${1:-http://localhost:8080}"; falhas=0
CSP_SITE="default-src 'self'; img-src 'self' https: data:; script-src 'self'; style-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"

falhou() { echo "FALHOU $1"; falhas=$((falhas + 1)); }
valor() { sed -nE "s/^$1: (.*)$/\1/Ip" <<<"$resposta" | tr -d '\r'; }
pedir() { caminho="$1"; shift; resposta="$(curl -sk -m 20 -D - -o /dev/null "$@" "$url$caminho")"; status="$(sed -nE '1s/^[^ ]+ ([0-9]+).*/\1/p' <<<"$resposta")"; }
igual() { [ "$(valor "$1")" = "$2" ] || falhou "$caminho ($status): $1 = '$(valor "$1")', esperado '$2'"; }
espera_status() { [ "$status" = "$1" ] || falhou "$caminho: status $status, esperado $1"; }
basicos() {
  igual X-Content-Type-Options nosniff
  igual X-Frame-Options DENY
  igual Strict-Transport-Security "max-age=31536000; includeSubDomains"
  igual Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"
  [ -z "$(valor Server)" ] || falhou "$caminho ($status): expõe Server = '$(valor Server)'"
  [ -n "$(valor Content-Security-Policy)" ] || falhou "$caminho ($status): sem Content-Security-Policy"
}

for pagina in / /catalogo /dogmania-painel; do
  pedir "$pagina"; espera_status 200; basicos; igual Content-Security-Policy "$CSP_SITE"
done
# O painel não aparece nos buscadores; a loja, sim.
pedir /; igual X-Robots-Tag ""
pedir /dogmania-painel; igual X-Robots-Tag "noindex, nofollow"
# Arquivo que não existe mais (versão antiga após publicação): 404, sem cache e nunca o index.html.
pedir /assets/nao-existe.js; espera_status 404; basicos; igual Cache-Control no-store
pedir /imagens/nao-existe.webp; espera_status 404; basicos; igual Cache-Control no-store
# Os arquivos que existem continuam com cache imutável.
js="$(curl -sk "$url/" | grep -oE '/assets/index-[^"]+\.js' | head -1)"
pedir "${js:-/assets/ausente}"; espera_status 200; basicos; igual Cache-Control "public, max-age=31536000, immutable"
# A API manda a própria CSP, mais estrita; o site não pode afrouxá-la. Sem API, o 502 também sai protegido.
pedir /api/loja; basicos
if [ "$status" = 200 ]; then
  igual Content-Security-Policy "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  igual Referrer-Policy no-referrer
else
  espera_status 502
fi
# Corpo acima do limite (6 MB).
if [ "$status" = 200 ]; then
  grande="$(mktemp)"; head -c 7000000 /dev/zero >"$grande"
  pedir /api/admin/senha/recuperacao -X POST -H 'Content-Type: application/json' --data-binary "@$grande"
  rm -f "$grande"; espera_status 413; basicos
fi

[ "$falhas" = 0 ] && echo "cabeçalhos OK em $url" || { echo "$falhas falha(s)"; exit 1; }
