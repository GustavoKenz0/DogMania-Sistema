#!/usr/bin/env bash
# Uma varredura OWASP ZAP contra o ambiente descartável dogmania-zap (docs/backlog/varredura-zap-2026-12-18.md).
# Uso: scripts/zap/varrer.sh publico|painel PASTA_DE_SAIDA
# painel: ZAP_EMAIL e ZAP_SENHA com uma conta DESCARTÁVEL. A pasta de saída fica com a sessão em texto:
# use uma pasta fora do repositório. Nunca aponte para produção: a rede Docker é --internal e o alvo é
# fixo (dogmania.internal), então o ZAP não alcança mais nada.
set -euo pipefail
plano="$1"; saida="$2"; aqui="$(cd "$(dirname "$0")" && pwd)"
rede=dogmania-zap-isolada; api=dogmania-zap-api-1
imagem=ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c
[ "$(docker network inspect -f '{{.Internal}}' "$rede")" = true ] || { echo "a rede $rede precisa ser --internal" >&2; exit 1; }
mkdir -p "$saida"
# Certificado da CA local do Caddy: a verificação só é dispensada para este processo, que fala com localhost.
(cd "$aqui" && NODE_NO_WARNINGS=1 NODE_TLS_REJECT_UNAUTHORIZED=0 node preparar.mjs "$plano" "$saida")
inicio="$(date -u +%FT%TZ)"
MSYS_NO_PATHCONV=1 docker run --rm --network "$rede" -v "$saida:/zap/wrk:rw" "$imagem" \
  zap.sh -cmd -silent -autorun "/zap/wrk/$plano.yaml" >"$saida/$plano.log" 2>&1
grep -E "finished|found|Automation plan" "$saida/$plano.log"
echo "respostas de /api/admin durante a varredura:"
docker logs --since "$inicio" "$api" 2>&1 | grep -oE '/api/admin[^"]*" [0-9]{3}' | grep -oE '[0-9]{3}$' | sort | uniq -c | tee "$saida/$plano-status.txt"
if [ "$plano" = painel ]; then
  fim="$(curl -sk -o /dev/null -w '%{http_code}' -H "Cookie: dogmania_sessao=$(cat "$saida/sessao.txt")" https://localhost:8443/api/admin/sessao)"
  echo "sessão no fim da varredura: $fim"
  grep -q ' 501' "$saida/$plano-status.txt" && grep -q ' 20[01]' "$saida/$plano-status.txt" && [ "$fim" = 200 ] ||
    { echo "REPROVADA: a varredura não ficou autenticada" >&2; exit 1; }
fi
