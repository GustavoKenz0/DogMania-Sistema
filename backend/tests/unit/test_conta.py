"""F07 — domínio da conta administrativa: e-mail, senha nova e conta (RN-02, RN-03, RNF-12)."""

import pytest

from dogmania.domain.conta import (
    SENHA_MAX,
    SENHA_MIN,
    AdminAutenticado,
    ContaAdmin,
    EmailConta,
    Papel,
    SenhaNova,
)
from dogmania.domain.erros import ValorInvalido
from tests.fabricas import ADMIN, conta_admin


class TestEmailConta:
    def test_normaliza_espacos_e_caixa(self) -> None:
        assert EmailConta("  Loja@DogMania.com.br ").valor == "loja@dogmania.com.br"

    def test_iguais_depois_de_normalizar(self) -> None:
        assert EmailConta("A@B.COM") == EmailConta("a@b.com")

    @pytest.mark.parametrize(
        "texto",
        ["", "   ", "sem-arroba", "@dominio.com", "nome@", "a b@c.com", "a@@b.com", "a@b"],
    )
    def test_formato_invalido(self, texto: str) -> None:
        with pytest.raises(ValorInvalido) as erro:
            EmailConta(texto)
        assert erro.value.campo == "email"

    def test_limite_254(self) -> None:
        no_limite = "a" * 64 + "@" + "b" * 185 + ".com"
        assert len(no_limite) == 254
        assert EmailConta(no_limite).valor == no_limite
        with pytest.raises(ValorInvalido):
            EmailConta("x" + no_limite)


class TestSenhaNova:
    def test_limites(self) -> None:
        assert SenhaNova("a" * SENHA_MIN).valor == "a" * SENHA_MIN
        assert SenhaNova("a" * SENHA_MAX).valor == "a" * SENHA_MAX

    @pytest.mark.parametrize("texto", ["a" * (SENHA_MIN - 1), "a" * (SENHA_MAX + 1), " " * 20])
    def test_recusa(self, texto: str) -> None:
        with pytest.raises(ValorInvalido) as erro:
            SenhaNova(texto)
        assert erro.value.campo == "nova_senha"

    def test_nao_aparece_na_representacao(self) -> None:
        assert "segredo-muito-longo" not in repr(SenhaNova("segredo-muito-longo"))


class TestContaAdmin:
    def test_autenticado_tem_conta_e_papel(self) -> None:
        conta = conta_admin(papel=Papel.SUPER_ADMIN)
        assert conta.autenticado() == AdminAutenticado(conta.id, Papel.SUPER_ADMIN)

    def test_nova_conta_comeca_ativa(self) -> None:
        conta = ContaAdmin.nova(EmailConta("dono@dogmania.com.br"), "hash", Papel.SUPER_ADMIN)
        assert conta.ativa
        assert conta.id != ADMIN.conta_id

    def test_hash_nao_aparece_na_representacao(self) -> None:
        assert "hash-secreto" not in repr(conta_admin(senha_hash="hash-secreto"))

    def test_papeis_iguais_em_permissao(self) -> None:
        """RN-03: não existe nenhuma permissão exclusiva; os dois papéis são só rótulos."""
        assert {p.value for p in Papel} == {"ADMIN", "SUPER_ADMIN"}
