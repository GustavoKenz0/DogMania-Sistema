"""Acesso administrativo: entrar, recuperar a senha e gerir contas (F07, ADR-003)."""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import timedelta

from dogmania.application.erros import (
    CredenciaisInvalidas,
    LinkInvalido,
    MuitasTentativas,
    ServicoIndisponivel,
)
from dogmania.application.ports.inbound.acesso import (
    EntrarPort,
    GerirContasAdminPort,
    PedirRecuperacaoSenhaPort,
    RedefinirSenhaPort,
    SessaoIniciada,
)
from dogmania.application.ports.outbound.acesso import (
    HasherSenhaPort,
    JanelaLimite,
    LimitadorTentativasPort,
)
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.ports.outbound.servicos import (
    FalhaEnvioEmail,
    MensagemEmail,
    NotificadorEmailPort,
    SessaoAdminPort,
)
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort
from dogmania.application.tokens import gerar_token, hash_token
from dogmania.domain.conta import (
    DURACAO_SESSAO,
    ContaAdmin,
    EmailConta,
    Papel,
    SenhaNova,
)
from dogmania.domain.erros import RegraVioladaError, ValorInvalido

log = logging.getLogger(__name__)

__all__ = [
    "DURACAO_SESSAO",
    "LIMITE_LOGIN_EMAIL",
    "LIMITE_LOGIN_IP",
    "LIMITE_RECUPERACAO_IP",
    "VALIDADE_LINK",
    "Entrar",
    "GerirContasAdmin",
    "PedirRecuperacaoSenha",
    "RedefinirSenha",
]

LIMITE_LOGIN_IP = JanelaLimite(10, timedelta(minutes=5))  # RF-COM-03
LIMITE_LOGIN_EMAIL = JanelaLimite(10, timedelta(minutes=15))  # ADR-003, 2.3
LIMITE_RECUPERACAO_IP = JanelaLimite(5, timedelta(minutes=15))  # ADR-003, 2.3
VALIDADE_LINK = timedelta(minutes=30)  # ADR-003, 2.4

UowFactory = Callable[[], UnitOfWorkPort]


@contextmanager
def _infraestrutura(operacao: str) -> Iterator[None]:
    """Falha de banco ou de sessão vira ``ServicoIndisponivel`` (nunca "senha errada")."""
    try:
        yield
    except (CredenciaisInvalidas, LinkInvalido, MuitasTentativas, ValorInvalido):
        raise
    except Exception as erro:
        log.warning("%s: falha de infraestrutura", operacao, exc_info=True)
        raise ServicoIndisponivel from erro


def _email_ou_none(texto: str) -> EmailConta | None:
    try:
        return EmailConta(texto)
    except ValorInvalido:
        return None


def _barrar_se_excedeu(
    limitador: LimitadorTentativasPort, chave: str, regra: JanelaLimite, relogio: RelogioPort
) -> None:
    espera = limitador.espera(chave, regra, relogio.agora())
    if espera is not None:
        raise MuitasTentativas(espera)


class Entrar(EntrarPort):
    def __init__(
        self,
        uow_factory: UowFactory,
        sessoes: SessaoAdminPort,
        hasher: HasherSenhaPort,
        limitador: LimitadorTentativasPort,
        relogio: RelogioPort,
    ) -> None:
        self._uow_factory = uow_factory
        self._sessoes = sessoes
        self._hasher = hasher
        self._limitador = limitador
        self._relogio = relogio
        self._hash_ficticio: str | None = None

    def _conferir_sem_conta(self, senha: str) -> None:
        """Gasta o mesmo tempo de uma conta real, para o tempo não revelar a conta."""
        if self._hash_ficticio is None:
            self._hash_ficticio = self._hasher.gerar(gerar_token())
        self._hasher.conferir(self._hash_ficticio, senha)

    def executar(self, email: str, senha: str, origem: str) -> SessaoIniciada:
        chave_ip = f"login:ip:{origem}"
        _barrar_se_excedeu(self._limitador, chave_ip, LIMITE_LOGIN_IP, self._relogio)
        self._limitador.registrar(chave_ip, LIMITE_LOGIN_IP, self._relogio.agora())

        endereco = _email_ou_none(email)
        chave_email = f"login:email:{endereco.valor if endereco else email.strip().lower()}"
        _barrar_se_excedeu(self._limitador, chave_email, LIMITE_LOGIN_EMAIL, self._relogio)

        with _infraestrutura("login"):
            conta = self._autenticar(endereco, senha)
        if conta is None:
            self._limitador.registrar(chave_email, LIMITE_LOGIN_EMAIL, self._relogio.agora())
            raise CredenciaisInvalidas
        self._limitador.limpar(chave_email)
        admin = conta.autenticado()
        with _infraestrutura("login"):
            sessao = self._sessoes.criar(admin, self._relogio.agora())
        return SessaoIniciada(admin=admin, sessao=sessao)

    def _autenticar(self, endereco: EmailConta | None, senha: str) -> ContaAdmin | None:
        with self._uow_factory() as uow:
            conta = uow.contas.obter_por_email(endereco) if endereco else None
            if conta is None:
                self._conferir_sem_conta(senha)
                return None
            if not self._hasher.conferir(conta.senha_hash, senha) or not conta.ativa:
                return None
            if self._hasher.precisa_refazer(conta.senha_hash):
                conta.senha_hash = self._hasher.gerar(senha)
                uow.contas.salvar(conta)
                uow.commit()
            return conta


class PedirRecuperacaoSenha(PedirRecuperacaoSenhaPort):
    def __init__(
        self,
        uow_factory: UowFactory,
        notificador: NotificadorEmailPort,
        limitador: LimitadorTentativasPort,
        relogio: RelogioPort,
        url_site: str,
    ) -> None:
        self._uow_factory = uow_factory
        self._notificador = notificador
        self._limitador = limitador
        self._relogio = relogio
        self._url_site = url_site.rstrip("/")

    def executar(self, email: str, origem: str) -> None:
        chave_ip = f"recuperacao:ip:{origem}"
        _barrar_se_excedeu(self._limitador, chave_ip, LIMITE_RECUPERACAO_IP, self._relogio)
        self._limitador.registrar(chave_ip, LIMITE_RECUPERACAO_IP, self._relogio.agora())

        endereco = _email_ou_none(email)
        if endereco is None:
            return
        token = gerar_token()
        with _infraestrutura("recuperação de senha"), self._uow_factory() as uow:
            conta = uow.contas.obter_por_email(endereco)
            if conta is None or not conta.ativa:
                return
            agora = self._relogio.agora()
            uow.recuperacoes.registrar(conta.id, hash_token(token), agora, agora + VALIDADE_LINK)
            uow.commit()
        self._enviar(endereco, token)

    def _enviar(self, endereco: EmailConta, token: str) -> None:
        link = f"{self._url_site}/dogmania-painel/redefinir-senha#token={token}"
        minutos = int(VALIDADE_LINK.total_seconds() // 60)
        corpo = (
            "Recebemos um pedido para redefinir a senha do painel da Dogmania.\n\n"
            f"Para criar uma nova senha, abra o link abaixo em até {minutos} minutos:\n"
            f"{link}\n\n"
            "O link funciona uma única vez. Se você não pediu, ignore este e-mail: "
            "sua senha atual continua valendo.\n"
        )
        mensagem = MensagemEmail(
            destinatario=endereco.valor, assunto="Dogmania: redefinir senha", corpo_texto=corpo
        )
        try:
            self._notificador.enviar(mensagem)
        except FalhaEnvioEmail:
            # A resposta continua igual (não revela a conta); o token não vai para o log.
            log.warning("recuperação de senha: o provedor de e-mail recusou o envio")


class RedefinirSenha(RedefinirSenhaPort):
    def __init__(
        self,
        uow_factory: UowFactory,
        sessoes: SessaoAdminPort,
        hasher: HasherSenhaPort,
        relogio: RelogioPort,
    ) -> None:
        self._uow_factory = uow_factory
        self._sessoes = sessoes
        self._hasher = hasher
        self._relogio = relogio

    def executar(self, token: str, nova_senha: str) -> None:
        senha = SenhaNova(nova_senha)  # Antes de gastar o link: senha fraca não o consome.
        with _infraestrutura("redefinição de senha"), self._uow_factory() as uow:
            conta_id = uow.recuperacoes.consumir(hash_token(token), self._relogio.agora())
            conta = uow.contas.obter(conta_id) if conta_id else None
            if conta is None or not conta.ativa:
                raise LinkInvalido
            conta.senha_hash = self._hasher.gerar(senha.valor)
            uow.contas.salvar(conta)
            uow.commit()
        with _infraestrutura("redefinição de senha"):
            self._sessoes.encerrar_da_conta(conta.id)


class GerirContasAdmin(GerirContasAdminPort):
    def __init__(
        self, uow_factory: UowFactory, sessoes: SessaoAdminPort, hasher: HasherSenhaPort
    ) -> None:
        self._uow_factory = uow_factory
        self._sessoes = sessoes
        self._hasher = hasher

    def criar(self, email: str, papel: Papel, senha: str) -> ContaAdmin:
        endereco = EmailConta(email)
        senha_valida = SenhaNova(senha)
        with self._uow_factory() as uow:
            if uow.contas.obter_por_email(endereco) is not None:
                raise RegraVioladaError("email_em_uso", "Já existe uma conta com este e-mail.")
            conta = ContaAdmin.nova(endereco, self._hasher.gerar(senha_valida.valor), papel)
            uow.contas.adicionar(conta)
            uow.commit()
        return conta

    def _alterar(self, email: str, mudanca: Callable[[ContaAdmin], None]) -> ContaAdmin:
        with self._uow_factory() as uow:
            conta = uow.contas.obter_por_email(EmailConta(email))
            if conta is None:
                raise RegraVioladaError("conta_inexistente", "Nenhuma conta com este e-mail.")
            mudanca(conta)
            uow.contas.salvar(conta)
            uow.commit()
        return conta

    def definir_ativa(self, email: str, *, ativa: bool) -> None:
        def aplicar(conta: ContaAdmin) -> None:
            conta.ativa = ativa

        conta = self._alterar(email, aplicar)
        if not ativa:
            self._sessoes.encerrar_da_conta(conta.id)

    def trocar_senha(self, email: str, senha: str) -> None:
        senha_valida = SenhaNova(senha)

        def aplicar(conta: ContaAdmin) -> None:
            conta.senha_hash = self._hasher.gerar(senha_valida.valor)

        conta = self._alterar(email, aplicar)
        self._sessoes.encerrar_da_conta(conta.id)
