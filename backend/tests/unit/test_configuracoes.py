import pytest
from pydantic import ValidationError

from dogmania.config.configuracoes import Configuracoes


def test_variaveis_vazias_contam_como_ausentes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DOGMANIA_TOKEN_ADMIN_DESENVOLVIMENTO", "")
    monkeypatch.setenv("DOGMANIA_EMAIL_ALERTAS", "")
    monkeypatch.setenv("DOGMANIA_DATABASE_URL", "")
    config = Configuracoes()
    assert config.token_admin_desenvolvimento is None
    assert config.email_alertas is None
    assert config.database_url is None


def test_producao_exige_banco() -> None:
    with pytest.raises(ValidationError):
        Configuracoes(ambiente="producao")


def test_token_de_desenvolvimento_curto_e_recusado() -> None:
    with pytest.raises(ValidationError):
        Configuracoes(token_admin_desenvolvimento="curto")


def test_segredos_nao_aparecem_na_representacao() -> None:
    config = Configuracoes(token_admin_desenvolvimento="segredo-muito-longo-123")
    assert "segredo-muito-longo-123" not in repr(config)
