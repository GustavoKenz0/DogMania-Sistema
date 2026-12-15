"""Configuração por variáveis de ambiente (prefixo DOGMANIA_). Segredos nunca no repositório."""

from __future__ import annotations

from typing import Literal, Self

from pydantic import SecretStr, field_validator, model_validator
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

    @field_validator("database_url", "token_admin_desenvolvimento", "email_alertas", mode="before")
    @classmethod
    def _vazio_e_ausente(cls, valor: object) -> object:
        """No Compose, variável não preenchida chega como texto vazio."""
        return None if isinstance(valor, str) and not valor.strip() else valor

    @property
    def em_producao(self) -> bool:
        return self.ambiente == "producao"

    @model_validator(mode="after")
    def _producao_exige_banco(self) -> Self:
        if self.em_producao and self.database_url is None:
            raise ValueError("DOGMANIA_DATABASE_URL é obrigatória em produção")
        token = self.token_admin_desenvolvimento
        if token is not None and len(token.get_secret_value()) < 16:
            raise ValueError("DOGMANIA_TOKEN_ADMIN_DESENVOLVIMENTO precisa de 16+ caracteres")
        return self
