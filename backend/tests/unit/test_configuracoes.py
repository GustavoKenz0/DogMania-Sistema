from typing import ClassVar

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


BANCO = "postgresql+psycopg://u:s@h/d"


def test_producao_exige_site_https() -> None:
    """ADR-003: o link de recuperação de senha só sai por HTTPS em produção."""
    with pytest.raises(ValidationError):
        Configuracoes(ambiente="producao", database_url=BANCO, url_site="http://loja.example")
    config = Configuracoes(ambiente="producao", database_url=BANCO, url_site="https://loja.example")
    assert config.url_site == "https://loja.example"


def test_producao_exige_cookie_seguro() -> None:
    with pytest.raises(ValidationError):
        Configuracoes(
            ambiente="producao",
            database_url=BANCO,
            url_site="https://loja.example",
            cookie_seguro=False,
        )


def test_senha_smtp_nao_aparece() -> None:
    config = Configuracoes(smtp_host="smtp.example", smtp_senha="senha-smtp-secreta")
    assert "senha-smtp-secreta" not in repr(config)
    assert config.smtp_porta == 587


@pytest.mark.parametrize(
    ("email", "smtp", "esperado"),
    [
        ("dono@exemplo.com", None, None),
        (None, "smtp.example", None),
        ("dono@exemplo.com", "smtp.example", "dono@exemplo.com"),
    ],
)
def test_destino_dos_alertas_exige_email_e_smtp(
    email: str | None, smtp: str | None, esperado: str | None
) -> None:
    config = Configuracoes(ambiente="teste", email_alertas=email, smtp_host=smtp)
    assert config.destino_alertas == esperado
    assert "dono@exemplo.com" not in repr(config)


class TestNaVercel:
    """ADR-012: variável esquecida na Vercel derruba a subida, em vez de abrir uma brecha."""

    BASE: ClassVar[dict[str, str]] = {
        "VERCEL": "1",
        "DOGMANIA_AMBIENTE": "producao",
        "DOGMANIA_DATABASE_URL": BANCO,
        "DOGMANIA_URL_SITE": "https://loja.example",
        "DOGMANIA_CABECALHO_IP": "x-forwarded-for",
    }

    def test_completa_sobe(self, monkeypatch: pytest.MonkeyPatch) -> None:
        for nome, valor in self.BASE.items():
            monkeypatch.setenv(nome, valor)
        assert Configuracoes().cabecalho_ip == "x-forwarded-for"

    @pytest.mark.parametrize(
        ("nome", "valor"),
        [
            ("DOGMANIA_AMBIENTE", "desenvolvimento"),
            ("DOGMANIA_CABECALHO_IP", ""),
            ("DOGMANIA_CABECALHO_IP", "x-fowarded-for"),
        ],
    )
    def test_variavel_errada_nao_sobe(
        self, monkeypatch: pytest.MonkeyPatch, nome: str, valor: str
    ) -> None:
        for chave, certo in self.BASE.items():
            monkeypatch.setenv(chave, certo)
        monkeypatch.setenv(nome, valor)
        with pytest.raises(ValidationError, match=nome):
            Configuracoes()
