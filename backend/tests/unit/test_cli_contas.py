"""F07 — linha de comando das contas (o único jeito de criar conta: RF-ADM-01)."""

from __future__ import annotations

from collections.abc import Callable, Iterator

import pytest

from dogmania.adapters.outbound.memoria import (
    BancoEmMemoria,
    HasherSenhaFalso,
    SessaoAdminEmMemoria,
    UnitOfWorkEmMemoria,
)
from dogmania.application.use_cases.acesso import GerirContasAdmin
from dogmania.contas import executar
from dogmania.domain.conta import EmailConta, Papel


@pytest.fixture
def banco() -> BancoEmMemoria:
    return BancoEmMemoria()


@pytest.fixture
def contas(banco: BancoEmMemoria) -> GerirContasAdmin:
    return GerirContasAdmin(
        lambda: UnitOfWorkEmMemoria(banco), SessaoAdminEmMemoria(banco), HasherSenhaFalso()
    )


def _leitor(*respostas: str) -> Callable[[str], str]:
    fila: Iterator[str] = iter(respostas)
    return lambda _prompt: next(fila)


def test_criar_pede_a_senha_duas_vezes(banco: BancoEmMemoria, contas: GerirContasAdmin) -> None:
    senha = "senha-do-dono-123"
    codigo = executar(
        ["criar", "dono@dogmania.com.br", "--papel", "SUPER_ADMIN"],
        contas,
        _leitor(senha, senha),
    )
    assert codigo == 0
    conta = next(iter(banco.contas.values()))
    assert conta.email == EmailConta("dono@dogmania.com.br")
    assert conta.papel is Papel.SUPER_ADMIN


def test_senhas_diferentes(banco: BancoEmMemoria, contas: GerirContasAdmin) -> None:
    codigo = executar(
        ["criar", "dono@dogmania.com.br", "--papel", "ADMIN"],
        contas,
        _leitor("senha-do-dono-123", "outra-senha-1234"),
    )
    assert codigo == 2
    assert banco.contas == {}


def test_desativar_ativar_e_conta_inexistente(
    banco: BancoEmMemoria, contas: GerirContasAdmin, capsys: pytest.CaptureFixture[str]
) -> None:
    contas.criar("loja@dogmania.com.br", Papel.ADMIN, "senha-da-loja-123")
    assert executar(["desativar", "loja@dogmania.com.br"], contas) == 0
    assert not next(iter(banco.contas.values())).ativa
    assert executar(["ativar", "loja@dogmania.com.br"], contas) == 0
    assert next(iter(banco.contas.values())).ativa
    assert executar(["desativar", "ninguem@dogmania.com.br"], contas) == 1
    assert "Nenhuma conta" in capsys.readouterr().err


def test_trocar_senha(banco: BancoEmMemoria, contas: GerirContasAdmin) -> None:
    contas.criar("loja@dogmania.com.br", Papel.ADMIN, "senha-da-loja-123")
    nova = "senha-nova-da-loja"
    assert executar(["senha", "loja@dogmania.com.br"], contas, _leitor(nova, nova)) == 0
    assert next(iter(banco.contas.values())).senha_hash == f"falso${nova}"


def test_papel_invalido(contas: GerirContasAdmin) -> None:
    with pytest.raises(SystemExit):
        executar(["criar", "x@y.com", "--papel", "CLIENTE"], contas)
