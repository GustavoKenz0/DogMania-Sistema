"""F07 — adaptadores SQL de acesso: contas, sessões e links de recuperação (PostgreSQL real)."""

from __future__ import annotations

import hashlib
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import Engine, select

from dogmania.adapters.outbound.sqlalchemy.sessoes import SessaoAdminSql
from dogmania.adapters.outbound.sqlalchemy.tabelas import recuperacoes_senha, sessoes_admin
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
from dogmania.domain.conta import ContaAdmin, EmailConta, Papel
from tests.fabricas import AGORA

DUAS_HORAS = timedelta(hours=2)


@pytest.fixture
def uow(banco_limpo: Engine) -> FabricaUnitOfWorkSql:
    return FabricaUnitOfWorkSql(banco_limpo)


@pytest.fixture
def conta(uow: FabricaUnitOfWorkSql) -> ContaAdmin:
    nova = ContaAdmin.nova(EmailConta("Loja@Dogmania.com.br"), "hash-argon", Papel.ADMIN)
    with uow() as u:
        u.contas.adicionar(nova)
        u.commit()
    return nova


class TestContas:
    def test_busca_sem_caixa_e_salva(self, uow: FabricaUnitOfWorkSql, conta: ContaAdmin) -> None:
        with uow() as u:
            achada = u.contas.obter_por_email(EmailConta("LOJA@dogmania.com.br"))
            assert achada is not None and achada.id == conta.id
            achada.ativa = False
            achada.senha_hash = "outro-hash"
            u.contas.salvar(achada)
            u.commit()
        with uow() as u:
            relida = u.contas.obter(conta.id)
        assert relida is not None
        assert (relida.ativa, relida.senha_hash, relida.papel) == (False, "outro-hash", Papel.ADMIN)

    def test_inexistente(self, uow: FabricaUnitOfWorkSql) -> None:
        with uow() as u:
            assert u.contas.obter_por_email(EmailConta("x@y.com")) is None
            assert u.contas.obter(uuid4()) is None


class TestSessoes:
    def test_banco_guarda_so_o_hash(self, banco_limpo: Engine, conta: ContaAdmin) -> None:
        sessoes = SessaoAdminSql(banco_limpo, DUAS_HORAS)
        criada = sessoes.criar(conta.autenticado(), AGORA)
        with banco_limpo.connect() as conexao:
            linha = conexao.execute(select(sessoes_admin)).one()
        assert linha.token_hash == hashlib.sha256(criada.token.encode()).hexdigest()
        assert criada.token not in str(tuple(linha))

    def test_expiracao_deslizante(self, banco_limpo: Engine, conta: ContaAdmin) -> None:
        sessoes = SessaoAdminSql(banco_limpo, DUAS_HORAS)
        criada = sessoes.criar(conta.autenticado(), AGORA)
        assert criada.expira_em == AGORA + DUAS_HORAS
        uso = AGORA + timedelta(hours=1, minutes=59)
        ativa = sessoes.obter(criada.token, uso)
        assert ativa is not None
        assert ativa.admin == conta.autenticado()
        assert ativa.csrf == criada.csrf
        assert ativa.expira_em == uso + DUAS_HORAS
        assert sessoes.validar(criada.token, uso + DUAS_HORAS) is None

    def test_conta_inativa_e_encerramento(
        self, banco_limpo: Engine, uow: FabricaUnitOfWorkSql, conta: ContaAdmin
    ) -> None:
        sessoes = SessaoAdminSql(banco_limpo, DUAS_HORAS)
        a = sessoes.criar(conta.autenticado(), AGORA)
        b = sessoes.criar(conta.autenticado(), AGORA)
        sessoes.encerrar(a.token)
        assert sessoes.validar(a.token, AGORA) is None
        assert sessoes.validar(b.token, AGORA) is not None
        with uow() as u:
            relida = u.contas.obter(conta.id)
            assert relida is not None
            relida.ativa = False
            u.contas.salvar(relida)
            u.commit()
        assert sessoes.validar(b.token, AGORA) is None
        sessoes.encerrar_da_conta(conta.id)
        with banco_limpo.connect() as conexao:
            abertas = conexao.execute(
                select(sessoes_admin).where(sessoes_admin.c.encerrada_em.is_(None))
            ).all()
        assert abertas == []

    def test_csrf(self, banco_limpo: Engine, conta: ContaAdmin) -> None:
        sessoes = SessaoAdminSql(banco_limpo, DUAS_HORAS)
        criada = sessoes.criar(conta.autenticado(), AGORA)
        assert sessoes.csrf_confere(criada.token, criada.csrf)
        assert not sessoes.csrf_confere(criada.token, "outro")
        assert sessoes.validar("desconhecido", AGORA) is None


class TestRecuperacoes:
    def test_uso_unico_validade_e_substituicao(
        self, banco_limpo: Engine, uow: FabricaUnitOfWorkSql, conta: ContaAdmin
    ) -> None:
        with uow() as u:
            u.recuperacoes.registrar(conta.id, "h1", AGORA, AGORA + timedelta(minutes=30))
            u.recuperacoes.registrar(conta.id, "h2", AGORA, AGORA + timedelta(minutes=30))
            u.commit()
        with uow() as u:
            assert u.recuperacoes.consumir("h1", AGORA) is None
            assert u.recuperacoes.consumir("h2", AGORA + timedelta(minutes=30)) is None
            assert u.recuperacoes.consumir("h2", AGORA) == conta.id
            assert u.recuperacoes.consumir("h2", AGORA) is None
            u.commit()
        with banco_limpo.connect() as conexao:
            hashes = conexao.execute(select(recuperacoes_senha.c.token_hash)).scalars().all()
        assert sorted(hashes) == ["h1", "h2"]
