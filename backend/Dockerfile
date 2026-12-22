# API Dogmania (FastAPI). Duas etapas: a imagem final não leva pip nem ferramentas de build,
# só o ambiente virtual com as dependências (menos superfície para CVEs).
FROM python:3.13-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
RUN python -m venv /opt/venv
COPY pyproject.toml ./
COPY src ./src
RUN /opt/venv/bin/pip install . \
    && /opt/venv/bin/pip uninstall -y pip

FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH=/opt/venv/bin:$PATH
# Correções de segurança do Debian publicadas depois da imagem base; sem pip no sistema.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && python -m pip uninstall -y pip \
    && rm -rf /usr/local/lib/python3.13/ensurepip \
    && useradd --system --uid 10001 --no-create-home dogmania \
    && install -d -o dogmania /srv/imagens /var/lib/dogmania-worker
# Os volumes herdam este dono ao serem criados: API e worker gravam sem root (ADR-008, ADR-010).
COPY --from=build /opt/venv /opt/venv

USER dogmania
WORKDIR /app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health/live', timeout=2).status == 200 else 1)"
CMD ["uvicorn", "dogmania.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
