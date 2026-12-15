"""F07 — adaptadores reais sem banco: Argon2id, limitador e e-mail (ADR-003)."""

from __future__ import annotations

import smtplib
from datetime import timedelta

import pytest
from argon2 import PasswordHasher

from dogmania.adapters.outbound.email import NotificadorEmailNaoConfigurado, NotificadorEmailSmtp
from dogmania.adapters.outbound.memoria import LimitadorTentativasEmMemoria
from dogmania.adapters.outbound.senha_argon2 import HasherSenhaArgon2
from dogmania.application.ports.outbound.acesso import JanelaLimite
from dogmania.application.ports.outbound.servicos import FalhaEnvioEmail, MensagemEmail
from tests.fabricas import AGORA

MENSAGEM = MensagemEmail("dono@dogmania.com.br", "Assunto", "Corpo")


class TestArgon2:
    def test_gera_argon2id_sem_a_senha(self) -> None:
        hasher = HasherSenhaArgon2()
        senha_hash = hasher.gerar("senha-bem-longa-1")
        assert senha_hash.startswith("$argon2id$")
        assert "senha-bem-longa-1" not in senha_hash
        assert hasher.conferir(senha_hash, "senha-bem-longa-1")
        assert not hasher.conferir(senha_hash, "senha-bem-longa-2")
        assert not hasher.precisa_refazer(senha_hash)

    @pytest.mark.parametrize("invalido", ["!", "", "$argon2id$quebrado"])
    def test_hash_invalido_nao_levanta(self, invalido: str) -> None:
        hasher = HasherSenhaArgon2()
        assert not hasher.conferir(invalido, "qualquer")
        assert hasher.precisa_refazer(invalido)

    def test_parametros_antigos_pedem_refazer(self) -> None:
        antigo = HasherSenhaArgon2(PasswordHasher(time_cost=1, memory_cost=8192)).gerar("x" * 12)
        assert HasherSenhaArgon2().precisa_refazer(antigo)


class TestLimitador:
    def test_janela_deslizante(self) -> None:
        limitador = LimitadorTentativasEmMemoria()
        regra = JanelaLimite(2, timedelta(minutes=5))
        limitador.registrar("k", regra, AGORA)
        limitador.registrar("k", regra, AGORA + timedelta(minutes=1))
        assert limitador.espera("k", regra, AGORA + timedelta(minutes=2)) == timedelta(minutes=3)
        assert limitador.espera("k", regra, AGORA + timedelta(minutes=5)) is None
        assert limitador.espera("outra", regra, AGORA) is None
        limitador.limpar("k")
        assert limitador.espera("k", regra, AGORA + timedelta(minutes=2)) is None

    def test_memoria_limitada(self) -> None:
        limitador = LimitadorTentativasEmMemoria()
        limitador.MAX_CHAVES = 10
        regra = JanelaLimite(1, timedelta(minutes=5))
        for i in range(25):
            limitador.registrar(f"ip-{i}", regra, AGORA)
        assert limitador.espera("ip-24", regra, AGORA) is not None
        assert limitador.espera("ip-0", regra, AGORA) is None


class TestEmail:
    def test_nao_configurado_falha(self) -> None:
        with pytest.raises(FalhaEnvioEmail):
            NotificadorEmailNaoConfigurado().enviar(MENSAGEM)

    def test_falha_do_provedor_vira_falha_envio(self, monkeypatch: pytest.MonkeyPatch) -> None:
        def recusar(*_: object, **__: object) -> None:
            raise smtplib.SMTPConnectError(421, "fora")

        monkeypatch.setattr(smtplib, "SMTP", recusar)
        with pytest.raises(FalhaEnvioEmail):
            NotificadorEmailSmtp("smtp.example", 587, "loja@example").enviar(MENSAGEM)

    def test_envia_com_starttls_e_login(self, monkeypatch: pytest.MonkeyPatch) -> None:
        chamadas: list[str] = []

        class SmtpFalso:
            def __init__(self, host: str, porta: int, timeout: float) -> None:
                chamadas.append(f"conectar {host}:{porta}")

            def __enter__(self) -> SmtpFalso:
                return self

            def __exit__(self, *_: object) -> None:
                chamadas.append("sair")

            def starttls(self, context: object) -> None:
                chamadas.append("starttls")

            def login(self, usuario: str, senha: str) -> None:
                chamadas.append(f"login {usuario}")

            def send_message(self, email: object) -> None:
                chamadas.append("enviar")

        monkeypatch.setattr(smtplib, "SMTP", SmtpFalso)
        NotificadorEmailSmtp("smtp.example", 587, "loja@example", "usuario", "senha").enviar(
            MENSAGEM
        )
        assert chamadas == [
            "conectar smtp.example:587",
            "starttls",
            "login usuario",
            "enviar",
            "sair",
        ]
