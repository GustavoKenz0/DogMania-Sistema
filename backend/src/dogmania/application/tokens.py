"""Tokens opacos de sessão e de recuperação (ADR-003). O banco só vê o hash."""

from __future__ import annotations

import hashlib
import secrets


def gerar_token() -> str:
    """32 bytes aleatórios em base64 de URL (43 caracteres)."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """SHA-256 em hexadecimal: o que fica no banco no lugar do token."""
    return hashlib.sha256(token.encode()).hexdigest()


def csrf_da_sessao(token: str) -> str:
    """CSRF derivado do token da sessão. Sem o cookie (HttpOnly) não há como calcular."""
    return hashlib.sha256(f"csrf|{token}".encode()).hexdigest()
