from __future__ import annotations

import hmac
import secrets
import threading
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import UUID

from dogmania.adapters.outbound.memoria.banco import BancoEmMemoria
from dogmania.application.ports.outbound.acesso import (
    HasherSenhaPort,
    JanelaLimite,
    LimitadorTentativasPort,
)
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.ports.outbound.servicos import (
    ArmazenamentoImagemPort,
    FalhaEnvioEmail,
    FormatoImagem,
    MensagemEmail,
    NotificadorEmailPort,
    SessaoAdminPort,
    SessaoAtiva,
    SessaoCriada,
)
from dogmania.application.tokens import csrf_da_sessao, gerar_token
from dogmania.domain.conta import DURACAO_SESSAO, AdminAutenticado


class RelogioFixo(RelogioPort):
    def __init__(self, instante: datetime) -> None:
        if instante.tzinfo is None:
            raise ValueError("use datetime com fuso")
        self._instante = instante

    def agora(self) -> datetime:
        return self._instante

    def avancar(self, quanto: timedelta) -> None:
        self._instante += quanto


@dataclass(slots=True)
class _SessaoGuardada:
    admin: AdminAutenticado
    csrf: str
    expira_em: datetime
    duracao: timedelta


class SessaoAdminEmMemoria(SessaoAdminPort):
    """Sessões em memória com as mesmas regras do adaptador SQL (ADR-003, 2.1).

    Com ``banco``, a conta precisa existir e estar ativa a cada consulta, e o banco
    "indisponível" levanta erro (como o PostgreSQL fora do ar). Sem ``banco`` (testes antigos
    do Lote 0), só o token e a expiração são conferidos.
    """

    def __init__(
        self, banco: BancoEmMemoria | None = None, duracao: timedelta = DURACAO_SESSAO
    ) -> None:
        self._banco = banco
        self._duracao = duracao
        self._sessoes: dict[str, _SessaoGuardada] = {}

    def criar(
        self,
        admin: AdminAutenticado,
        agora: datetime,
        token: str | None = None,
        csrf: str | None = None,
        duracao: timedelta | None = None,
    ) -> SessaoCriada:
        token = token or gerar_token()
        csrf = csrf or csrf_da_sessao(token)
        duracao = duracao or self._duracao
        guardada = _SessaoGuardada(admin, csrf, agora + duracao, duracao)
        self._sessoes[token] = guardada
        return SessaoCriada(token=token, csrf=csrf, expira_em=guardada.expira_em)

    def _conta_ativa(self, admin: AdminAutenticado) -> bool:
        if self._banco is None:
            return True
        conta = self._banco.contas.get(admin.conta_id)
        return conta is not None and conta.ativa

    def obter(self, token: str, agora: datetime) -> SessaoAtiva | None:
        if self._banco is not None:
            self._banco.verificar_disponivel()
        guardada = self._sessoes.get(token)
        if guardada is None:
            return None
        if agora >= guardada.expira_em:
            del self._sessoes[token]  # RF-ADM-02: sem renovação depois de vencer.
            return None
        if not self._conta_ativa(guardada.admin):
            return None
        guardada.expira_em = agora + guardada.duracao
        return SessaoAtiva(guardada.admin, guardada.csrf, guardada.expira_em)

    def csrf_confere(self, token: str, csrf: str) -> bool:
        guardada = self._sessoes.get(token)
        return guardada is not None and hmac.compare_digest(guardada.csrf, csrf)

    def encerrar(self, token: str) -> None:
        self._sessoes.pop(token, None)

    def encerrar_da_conta(self, conta_id: UUID) -> None:
        for token in [t for t, s in self._sessoes.items() if s.admin.conta_id == conta_id]:
            del self._sessoes[token]


class LimitadorTentativasEmMemoria(LimitadorTentativasPort):
    """Janela deslizante por chave, por instância da API (RF-COM-03, ADR-003 2.3).

    É o adaptador de produção enquanto a API roda numa instância só. Seguro entre threads.
    """

    MAX_CHAVES = 50_000

    def __init__(self) -> None:
        self._registros: dict[str, deque[datetime]] = {}
        self._trava = threading.Lock()

    def _vigentes(self, chave: str, regra: JanelaLimite, agora: datetime) -> deque[datetime]:
        fila = self._registros.get(chave, deque())
        inicio = agora - regra.janela
        while fila and fila[0] <= inicio:
            fila.popleft()
        return fila

    def espera(self, chave: str, regra: JanelaLimite, agora: datetime) -> timedelta | None:
        with self._trava:
            fila = self._vigentes(chave, regra, agora)
            if len(fila) < regra.limite:
                return None
            return fila[-regra.limite] + regra.janela - agora

    def registrar(self, chave: str, regra: JanelaLimite, agora: datetime) -> None:
        with self._trava:
            fila = self._vigentes(chave, regra, agora)
            fila.append(agora)
            self._registros[chave] = fila
            if len(self._registros) > self.MAX_CHAVES:
                # Proteção de memória: descarta as chaves mais antigas (inseridas primeiro).
                for antiga in list(self._registros)[: self.MAX_CHAVES // 2]:
                    del self._registros[antiga]

    def limpar(self, chave: str) -> None:
        with self._trava:
            self._registros.pop(chave, None)


class HasherSenhaFalso(HasherSenhaPort):
    """Só para testes unitários: grava ``falso$<senha>``; ``antigo$<senha>`` pede refazer."""

    def gerar(self, senha: str) -> str:
        return f"falso${senha}"

    def conferir(self, senha_hash: str, senha: str) -> bool:
        return senha_hash in (f"falso${senha}", f"antigo${senha}")

    def precisa_refazer(self, senha_hash: str) -> bool:
        return senha_hash.startswith("antigo$")


class ArmazenamentoImagemEmMemoria(ArmazenamentoImagemPort):
    def __init__(self, url_base: str = "/imagens") -> None:
        self.arquivos: dict[str, bytes] = {}
        self._url_base = url_base.rstrip("/")

    def salvar(self, conteudo: bytes, formato: FormatoImagem) -> str:
        chave = f"produtos/{secrets.token_hex(16)}.{formato.value}"
        self.arquivos[chave] = conteudo
        return chave

    def existe(self, chave: str) -> bool:
        return chave in self.arquivos

    def remover(self, chave: str) -> None:
        self.arquivos.pop(chave, None)

    def url_publica(self, chave: str) -> str:
        return f"{self._url_base}/{chave}"


class NotificadorEmailEmMemoria(NotificadorEmailPort):
    def __init__(self) -> None:
        self.enviadas: list[MensagemEmail] = []
        self.falhar = False

    def enviar(self, mensagem: MensagemEmail) -> None:
        if self.falhar:
            raise FalhaEnvioEmail("falha simulada do provedor de e-mail")
        self.enviadas.append(mensagem)
