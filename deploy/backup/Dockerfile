# Backup diário da Dogmania (RNF-24, RNF-25, ADR-010): pg_dump da mesma versão do banco (16 no
# Compose; 18 no Neon, com --build-arg POSTGRES_IMAGEM, em nuvem.sh)
# + restic (criptografia, deduplicação e retenção) num armazenamento compatível com S3.
# Fixadas por digest: o restic recebe a senha das cópias e a chave do bucket.
ARG POSTGRES_IMAGEM=postgres:16-alpine@sha256:32d89e53fae4fdd5b1dfc4d5b3bab30ddc63bc11828467ac89f80e4fcb9ae585
FROM restic/restic:0.20.0@sha256:93999df80d4ac6cb148e82d2ef1fe6a81996f17ff535e772723538211b31555a AS restic

FROM ${POSTGRES_IMAGEM}
# gosu só serve ao servidor PostgreSQL; aqui seria um binário Go parado com CVEs.
RUN apk upgrade --no-cache && rm -f /usr/local/bin/gosu
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY dogmania-backup.sh /usr/local/bin/dogmania-backup
RUN chmod 0755 /usr/local/bin/dogmania-backup
ENV TZ=America/Sao_Paulo
ENTRYPOINT ["dogmania-backup"]
CMD ["laco"]
