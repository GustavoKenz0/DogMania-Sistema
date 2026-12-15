"""F07 — casos de uso de acesso: entrar, limites, sessão, recuperação e contas (Lote 1A)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import timedelta

import pytest

from dogmania.adapters.outbound.memoria import (
    BancoEmMemoria,
    HasherSenhaFalso,
    LimitadorTentativasEmMemoria,
    NotificadorEmailEmMemoria,
    RelogioFixo,
    SessaoAdminEmMemoria,
    UnitOfWorkEmMemoria,
)
from dogmania.application.erros import (
    CredenciaisInvalidas,
    LinkInvalido,
    MuitasTentativas,
    ServicoIndisponivel,
)
from dogmania.application.ports.outbound.acesso import JanelaLimite
from dogmania.application.use_cases.acesso import (
    DURACAO_SESSAO,
    LIMITE_LOGIN_EMAIL,
    LIMITE_LOGIN_IP,
    LIMITE_RECUPERACAO_IP,
    VALIDADE_LINK,
    Entrar,
    GerirContasAdmin,
    PedirRecuperacaoSenha,
    RedefinirSenha,
)
from dogmania.domain.conta import EmailConta, Papel
from dogmania.domain.erros import RegraVioladaError, ValorInvalido
from tests.fabricas import AGORA, SENHA, conta_admin

IP = "203.0.113.7"
URL_SITE = "https://dogmania.example"


@dataclass
class Cenario:
    banco: BancoEmMemoria
    relogio: RelogioFixo
    sessoes: SessaoAdminEmMemoria
    limitador: LimitadorTentativasEmMemoria
    email: NotificadorEmailEmMemoria
    entrar: Entrar
    pedir: PedirRecuperacaoSenha
    redefinir: RedefinirSenha
    contas: GerirContasAdmin


@pytest.fixture
def c() -> Cenario:
    banco = BancoEmMemoria.com_taxonomia_inicial()
    conta = conta_admin()
    banco.contas[conta.id] = conta
    relogio = RelogioFixo(AGORA)
    sessoes = SessaoAdminEmMemoria(banco)
    limitador = LimitadorTentativasEmMemoria()
    email = NotificadorEmailEmMemoria()
    hasher = HasherSenhaFalso()

    def uow() -> UnitOfWorkEmMemoria:
        return UnitOfWorkEmMemoria(banco)

    return Cenario(
        banco=banco,
        relogio=relogio,
        sessoes=sessoes,
        limitador=limitador,
        email=email,
        entrar=Entrar(uow, sessoes, hasher, limitador, relogio),
        pedir=PedirRecuperacaoSenha(uow, email, limitador, relogio, URL_SITE),
        redefinir=RedefinirSenha(uow, sessoes, hasher, relogio),
        contas=GerirContasAdmin(uow, sessoes, hasher),
    )


def _token_do_email(c: Cenario) -> str:
    achado = re.search(r"#token=([A-Za-z0-9_\-]+)", c.email.enviadas[-1].corpo_texto)
    assert achado is not None
    return achado.group(1)


class TestEntrar:
    def test_sucesso_cria_sessao_de_2_horas(self, c: Cenario) -> None:
        resultado = c.entrar.executar("  LOJA@dogmania.com.br ", SENHA, IP)
        assert resultado.admin.papel is Papel.ADMIN
        assert resultado.sessao.expira_em == AGORA + DURACAO_SESSAO
        assert timedelta(hours=2) == DURACAO_SESSAO
        assert c.sessoes.validar(resultado.sessao.token, AGORA) == resultado.admin

    @pytest.mark.parametrize(
        ("email", "senha"),
        [
            ("loja@dogmania.com.br", "senha-errada-123"),
            ("ninguem@dogmania.com.br", SENHA),
            ("nao-e-email", SENHA),
        ],
    )
    def test_recusa_sem_dizer_o_motivo(self, c: Cenario, email: str, senha: str) -> None:
        with pytest.raises(CredenciaisInvalidas):
            c.entrar.executar(email, senha, IP)

    def test_conta_inativa_recebe_a_mesma_recusa(self, c: Cenario) -> None:
        next(iter(c.banco.contas.values())).ativa = False
        with pytest.raises(CredenciaisInvalidas):
            c.entrar.executar("loja@dogmania.com.br", SENHA, IP)

    def test_hash_antigo_e_refeito(self, c: Cenario) -> None:
        conta = next(iter(c.banco.contas.values()))
        conta.senha_hash = f"antigo${SENHA}"
        c.entrar.executar("loja@dogmania.com.br", SENHA, IP)
        assert c.banco.contas[conta.id].senha_hash == f"falso${SENHA}"

    def test_banco_fora_do_ar_nao_vira_senha_errada(self, c: Cenario) -> None:
        c.banco.indisponivel = True
        with pytest.raises(ServicoIndisponivel):
            c.entrar.executar("loja@dogmania.com.br", SENHA, IP)


class TestLimites:
    def test_regras_documentadas(self) -> None:
        assert JanelaLimite(10, timedelta(minutes=5)) == LIMITE_LOGIN_IP
        assert JanelaLimite(10, timedelta(minutes=15)) == LIMITE_LOGIN_EMAIL
        assert JanelaLimite(5, timedelta(minutes=15)) == LIMITE_RECUPERACAO_IP

    def test_ip_conta_tentativas_aceitas(self, c: Cenario) -> None:
        """RF-COM-03: 10 tentativas do mesmo IP em 5 min, aceitas ou não."""
        for _ in range(10):
            c.entrar.executar("loja@dogmania.com.br", SENHA, IP)
        with pytest.raises(MuitasTentativas) as erro:
            c.entrar.executar("loja@dogmania.com.br", SENHA, IP)
        assert timedelta(0) < erro.value.espera <= timedelta(minutes=5)
        c.entrar.executar("loja@dogmania.com.br", SENHA, "198.51.100.1")

    def test_ip_libera_depois_da_janela(self, c: Cenario) -> None:
        for _ in range(10):
            c.entrar.executar("loja@dogmania.com.br", SENHA, IP)
        c.relogio.avancar(timedelta(minutes=5))
        c.entrar.executar("loja@dogmania.com.br", SENHA, IP)

    def test_bloqueio_nao_confere_a_senha(self, c: Cenario) -> None:
        for _ in range(10):
            with pytest.raises(CredenciaisInvalidas):
                c.entrar.executar("loja@dogmania.com.br", "senha-errada-123", IP)
        with pytest.raises(MuitasTentativas):
            c.entrar.executar("loja@dogmania.com.br", SENHA, IP)

    @pytest.mark.parametrize("email", ["loja@dogmania.com.br", "ninguem@dogmania.com.br"])
    def test_falhas_por_email_de_ips_diferentes(self, c: Cenario, email: str) -> None:
        """Vale igual para e-mail existente ou não: o bloqueio não revela a conta."""
        for i in range(10):
            with pytest.raises(CredenciaisInvalidas):
                c.entrar.executar(email, "senha-errada-123", f"10.0.0.{i}")
        with pytest.raises(MuitasTentativas):
            c.entrar.executar(email, SENHA, "10.0.1.1")
        c.relogio.avancar(timedelta(minutes=15))
        if email == "loja@dogmania.com.br":
            c.entrar.executar(email, SENHA, "10.0.1.1")

    def test_sucesso_zera_as_falhas_do_email(self, c: Cenario) -> None:
        for i in range(9):
            with pytest.raises(CredenciaisInvalidas):
                c.entrar.executar("loja@dogmania.com.br", "senha-errada-123", f"10.0.0.{i}")
        c.entrar.executar("loja@dogmania.com.br", SENHA, "10.0.2.1")
        with pytest.raises(CredenciaisInvalidas):
            c.entrar.executar("loja@dogmania.com.br", "senha-errada-123", "10.0.2.2")
        c.entrar.executar("loja@dogmania.com.br", SENHA, "10.0.2.3")


class TestSessao:
    def test_atividade_empurra_a_expiracao(self, c: Cenario) -> None:
        """RN-44: 2 horas sem atividade."""
        sessao = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        uso = AGORA + timedelta(hours=1, minutes=50)
        ativa = c.sessoes.obter(sessao.token, uso)
        assert ativa is not None
        assert ativa.expira_em == uso + DURACAO_SESSAO
        assert c.sessoes.validar(sessao.token, uso + timedelta(hours=1, minutes=59)) is not None

    def test_expira_apos_2_horas_sem_uso(self, c: Cenario) -> None:
        sessao = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        assert c.sessoes.validar(sessao.token, AGORA + timedelta(hours=2)) is None

    def test_sem_renovacao_depois_de_vencer(self, c: Cenario) -> None:
        sessao = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        assert c.sessoes.validar(sessao.token, AGORA + timedelta(hours=3)) is None
        assert c.sessoes.validar(sessao.token, AGORA) is None

    def test_conta_desativada_perde_a_sessao(self, c: Cenario) -> None:
        sessao = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        next(iter(c.banco.contas.values())).ativa = False
        assert c.sessoes.validar(sessao.token, AGORA) is None

    def test_csrf_da_sessao(self, c: Cenario) -> None:
        sessao = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        ativa = c.sessoes.obter(sessao.token, AGORA)
        assert ativa is not None and ativa.csrf == sessao.csrf
        assert c.sessoes.csrf_confere(sessao.token, sessao.csrf)
        assert not c.sessoes.csrf_confere(sessao.token, sessao.csrf + "x")
        assert sessao.csrf != sessao.token

    def test_encerrar_da_conta(self, c: Cenario) -> None:
        a = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        b = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        c.sessoes.encerrar_da_conta(next(iter(c.banco.contas)))
        assert c.sessoes.validar(a.token, AGORA) is None
        assert c.sessoes.validar(b.token, AGORA) is None

    def test_banco_fora_do_ar_levanta_erro(self, c: Cenario) -> None:
        sessao = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        c.banco.indisponivel = True
        with pytest.raises(ConnectionError):
            c.sessoes.validar(sessao.token, AGORA)


class TestRecuperacao:
    def test_envia_link_de_uso_unico(self, c: Cenario) -> None:
        c.pedir.executar(" Loja@DogMania.com.br ", IP)
        assert len(c.email.enviadas) == 1
        mensagem = c.email.enviadas[0]
        assert mensagem.destinatario == "loja@dogmania.com.br"
        assert f"{URL_SITE}/dogmania-painel/redefinir-senha#token=" in mensagem.corpo_texto
        assert "30 minutos" in mensagem.corpo_texto

    def test_banco_guarda_so_o_hash_do_link(self, c: Cenario) -> None:
        c.pedir.executar("loja@dogmania.com.br", IP)
        token = _token_do_email(c)
        assert token not in repr(c.banco.recuperacoes)

    @pytest.mark.parametrize("email", ["ninguem@dogmania.com.br", "nao-e-email"])
    def test_email_desconhecido_nao_envia(self, c: Cenario, email: str) -> None:
        c.pedir.executar(email, IP)
        assert c.email.enviadas == []

    def test_conta_inativa_nao_recebe(self, c: Cenario) -> None:
        next(iter(c.banco.contas.values())).ativa = False
        c.pedir.executar("loja@dogmania.com.br", IP)
        assert c.email.enviadas == []

    def test_falha_do_email_nao_aparece(self, c: Cenario) -> None:
        c.email.falhar = True
        c.pedir.executar("loja@dogmania.com.br", IP)

    def test_limite_por_ip(self, c: Cenario) -> None:
        for _ in range(5):
            c.pedir.executar("ninguem@dogmania.com.br", IP)
        with pytest.raises(MuitasTentativas):
            c.pedir.executar("loja@dogmania.com.br", IP)
        assert c.email.enviadas == []

    def test_redefinir_troca_a_senha_e_encerra_sessoes(self, c: Cenario) -> None:
        antiga = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        c.pedir.executar("loja@dogmania.com.br", IP)
        c.redefinir.executar(_token_do_email(c), "nova-senha-bem-longa")
        assert c.sessoes.validar(antiga.token, AGORA) is None
        with pytest.raises(CredenciaisInvalidas):
            c.entrar.executar("loja@dogmania.com.br", SENHA, IP)
        c.entrar.executar("loja@dogmania.com.br", "nova-senha-bem-longa", IP)

    def test_link_e_de_uso_unico(self, c: Cenario) -> None:
        c.pedir.executar("loja@dogmania.com.br", IP)
        token = _token_do_email(c)
        c.redefinir.executar(token, "nova-senha-bem-longa")
        with pytest.raises(LinkInvalido):
            c.redefinir.executar(token, "outra-senha-bem-longa")

    def test_link_vence_em_30_minutos(self, c: Cenario) -> None:
        assert timedelta(minutes=30) == VALIDADE_LINK
        c.pedir.executar("loja@dogmania.com.br", IP)
        c.relogio.avancar(VALIDADE_LINK)
        with pytest.raises(LinkInvalido):
            c.redefinir.executar(_token_do_email(c), "nova-senha-bem-longa")

    def test_novo_pedido_invalida_o_anterior(self, c: Cenario) -> None:
        c.pedir.executar("loja@dogmania.com.br", IP)
        primeiro = _token_do_email(c)
        c.pedir.executar("loja@dogmania.com.br", IP)
        segundo = _token_do_email(c)
        with pytest.raises(LinkInvalido):
            c.redefinir.executar(primeiro, "nova-senha-bem-longa")
        c.redefinir.executar(segundo, "nova-senha-bem-longa")

    def test_link_inventado(self, c: Cenario) -> None:
        with pytest.raises(LinkInvalido):
            c.redefinir.executar("inventado", "nova-senha-bem-longa")

    def test_senha_fraca_nao_gasta_o_link(self, c: Cenario) -> None:
        c.pedir.executar("loja@dogmania.com.br", IP)
        token = _token_do_email(c)
        with pytest.raises(ValorInvalido):
            c.redefinir.executar(token, "curta")
        c.redefinir.executar(token, "nova-senha-bem-longa")

    def test_conta_desativada_depois_do_pedido(self, c: Cenario) -> None:
        c.pedir.executar("loja@dogmania.com.br", IP)
        next(iter(c.banco.contas.values())).ativa = False
        with pytest.raises(LinkInvalido):
            c.redefinir.executar(_token_do_email(c), "nova-senha-bem-longa")


class TestGerirContas:
    def test_criar_e_entrar(self, c: Cenario) -> None:
        conta = c.contas.criar("Dono@Dogmania.com.br", Papel.SUPER_ADMIN, "senha-do-dono-123")
        assert conta.email == EmailConta("dono@dogmania.com.br")
        assert conta.senha_hash == "falso$senha-do-dono-123"  # passou pelo HasherSenhaPort
        resultado = c.entrar.executar("dono@dogmania.com.br", "senha-do-dono-123", IP)
        assert resultado.admin.papel is Papel.SUPER_ADMIN

    def test_email_repetido(self, c: Cenario) -> None:
        with pytest.raises(RegraVioladaError):
            c.contas.criar("LOJA@dogmania.com.br", Papel.ADMIN, "outra-senha-longa")

    def test_senha_fraca(self, c: Cenario) -> None:
        with pytest.raises(ValorInvalido):
            c.contas.criar("dono@dogmania.com.br", Papel.SUPER_ADMIN, "curta")

    def test_desativar_encerra_e_impede(self, c: Cenario) -> None:
        sessao = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        c.contas.definir_ativa("loja@dogmania.com.br", ativa=False)
        assert c.sessoes.validar(sessao.token, AGORA) is None
        with pytest.raises(CredenciaisInvalidas):
            c.entrar.executar("loja@dogmania.com.br", SENHA, IP)
        c.contas.definir_ativa("loja@dogmania.com.br", ativa=True)
        c.entrar.executar("loja@dogmania.com.br", SENHA, IP)

    def test_trocar_senha(self, c: Cenario) -> None:
        sessao = c.entrar.executar("loja@dogmania.com.br", SENHA, IP).sessao
        c.contas.trocar_senha("loja@dogmania.com.br", "senha-trocada-123")
        assert c.sessoes.validar(sessao.token, AGORA) is None
        c.entrar.executar("loja@dogmania.com.br", "senha-trocada-123", IP)

    def test_conta_inexistente(self, c: Cenario) -> None:
        with pytest.raises(RegraVioladaError):
            c.contas.definir_ativa("ninguem@dogmania.com.br", ativa=False)
