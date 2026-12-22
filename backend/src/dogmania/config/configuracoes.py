"""Configuração por variáveis de ambiente (prefixo DOGMANIA_). Segredos nunca no repositório."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Ambiente = Literal["desenvolvimento", "teste", "producao"]


class Configuracoes(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="DOGMANIA_", extra="ignore")

    ambiente: Ambiente = "desenvolvimento"
    # Sem URL, a API roda com adaptadores em memória (só fora de produção).
    database_url: SecretStr | None = None
    # Até o Lote 1A: token aceito como sessão de admin em desenvolvimento. Ignorado em produção.
    token_admin_desenvolvimento: SecretStr | None = None
    # RN-40: destino dos e-mails de alerta. Usado a partir do Lote 3.
    email_alertas: SecretStr | None = None
    cookie_seguro: bool = True
    # Cabeçalho com o IP de quem chama, quando a hospedagem o sobrescreve (na Vercel,
    # "x-forwarded-for", ADR-012). Só defina se ela garantir isso: do contrário, o visitante
    # escolheria o próprio IP e escaparia do limite de tentativas de login.
    cabecalho_ip: str | None = None
    # Endereço público do site: base do link de recuperação de senha (ADR-003, 2.4).
    url_site: str = "http://localhost:8080"
    # SMTP do provedor transacional (Lote 3). Sem host, fora de produção, o e-mail vai ao log.
    smtp_host: str | None = None
    smtp_porta: int = 587
    smtp_usuario: str | None = None
    smtp_senha: SecretStr | None = None
    smtp_remetente: str = "Dogmania <nao-responda@localhost>"

    # Endereço que o monitor do worker confere a cada minuto (F15, ADR-010). Sem valor, usa o
    # url_site; no Compose local é o Caddy pela rede interna.
    url_monitorada: str | None = None
    # Pasta do worker para a cópia local do estado do monitor (volume). Sem ela, um reinício com o
    # banco fora do ar pode repetir o e-mail de um alerta aberto.
    diretorio_worker: Path | None = None

    # Onde guardar as imagens enviadas (ADR-008). Com banco e sem valor, o envio fica desligado.
    diretorio_imagens: Path | None = None
    # Loja do Vercel Blob (ADR-012). A Vercel cria as variáveis, sem o nosso prefixo, ao ligar a
    # loja ao projeto: o ID, o token ou os dois. O diretório, se houver, tem prioridade.
    id_loja_blob: str | None = Field(default=None, validation_alias="BLOB_STORE_ID")
    token_blob: SecretStr | None = Field(default=None, validation_alias="BLOB_READ_WRITE_TOKEN")

    @field_validator(
        "database_url",
        "token_admin_desenvolvimento",
        "email_alertas",
        "cabecalho_ip",
        "smtp_host",
        "smtp_usuario",
        "smtp_senha",
        "diretorio_imagens",
        "id_loja_blob",
        "token_blob",
        mode="before",
    )
    @classmethod
    def _vazio_e_ausente(cls, valor: object) -> object:
        """No Compose, variável não preenchida chega como texto vazio."""
        return None if isinstance(valor, str) and not valor.strip() else valor

    @property
    def em_producao(self) -> bool:
        return self.ambiente == "producao"

    @property
    def loja_blob(self) -> str | None:
        """O token tem a forma ``vercel_blob_rw_<loja>_<segredo>``."""
        if self.id_loja_blob or self.token_blob is None:
            return self.id_loja_blob
        partes = self.token_blob.get_secret_value().split("_")
        return partes[3] if len(partes) >= 5 and partes[3] else None

    @property
    def destino_alertas(self) -> str | None:
        """RN-40: só há para onde avisar com destinatário e SMTP configurados."""
        if self.email_alertas is None or not self.smtp_host:
            return None
        return self.email_alertas.get_secret_value()

    @model_validator(mode="after")
    def _vercel_exige_producao(self) -> Self:
        """Sem isto, uma variável esquecida abriria a documentação da API e mandaria o link de
        recuperação de senha ao log, ou poria todos os visitantes no mesmo limite de login."""
        if os.environ.get("VERCEL"):
            if not self.em_producao:
                raise ValueError("DOGMANIA_AMBIENTE precisa ser producao na Vercel")
            if self.cabecalho_ip != "x-forwarded-for":
                raise ValueError("DOGMANIA_CABECALHO_IP precisa ser x-forwarded-for na Vercel")
        return self

    @model_validator(mode="after")
    def _producao_exige_banco(self) -> Self:
        if self.em_producao and self.database_url is None:
            raise ValueError("DOGMANIA_DATABASE_URL é obrigatória em produção")
        if self.em_producao and not self.url_site.startswith("https://"):
            raise ValueError("DOGMANIA_URL_SITE precisa ser https:// em produção")
        if self.em_producao and not self.cookie_seguro:
            raise ValueError("DOGMANIA_COOKIE_SEGURO não pode ser false em produção")
        token = self.token_admin_desenvolvimento
        if token is not None and len(token.get_secret_value()) < 16:
            raise ValueError("DOGMANIA_TOKEN_ADMIN_DESENVOLVIMENTO precisa de 16+ caracteres")
        return self
