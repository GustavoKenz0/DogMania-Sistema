"""Hash de senha com Argon2id (ADR-001 2.3, ADR-003 2.2)."""

from __future__ import annotations

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from dogmania.application.ports.outbound.acesso import HasherSenhaPort


class HasherSenhaArgon2(HasherSenhaPort):
    def __init__(self, hasher: PasswordHasher | None = None) -> None:
        # Padrão da biblioteca: Argon2id, perfil de baixa memória da RFC 9106.
        self._hasher = hasher or PasswordHasher()

    def gerar(self, senha: str) -> str:
        return self._hasher.hash(senha)

    def conferir(self, senha_hash: str, senha: str) -> bool:
        try:
            return self._hasher.verify(senha_hash, senha)
        except (VerificationError, InvalidHashError):
            return False

    def precisa_refazer(self, senha_hash: str) -> bool:
        try:
            return self._hasher.check_needs_rehash(senha_hash)
        except InvalidHashError:
            return True
