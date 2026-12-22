# Site estático (build do React) + proxy da API, num único Caddy.
FROM node:22-alpine AS site
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Caddy recompilado com as dependências Go corrigidas que a imagem oficial ainda não trouxe
# (apontadas pelo Trivy no CI). Quando a imagem oficial trouxer versões novas, remova os --replace.
FROM caddy:2-builder-alpine AS caddy
RUN xcaddy build \
    --replace github.com/klauspost/compress=github.com/klauspost/compress@v1.20.2 \
    --replace golang.org/x/net=golang.org/x/net@v0.65.0

FROM caddy:2-alpine
RUN apk upgrade --no-cache
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY deploy/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=site /app/dist /srv/site
