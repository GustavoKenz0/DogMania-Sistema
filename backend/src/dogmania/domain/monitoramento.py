"""Alertas operacionais (F15 · RN-40 · RNF-24 · ADR-010).

Um problema abre um alerta (evento de falha) e só fecha com a recuperação (evento de
recuperação). Enquanto continua aberto, verificações com falha não geram novos eventos: é isso
que impede e-mails repetidos.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from enum import StrEnum
from uuid import UUID, uuid4

LIMITE_EVENTOS_PAINEL = 30
# Mais velha que isso, a verificação não conta: o monitor parou (5 ciclos de 1 minuto).
VERIFICACAO_VALIDA = timedelta(minutes=5)
TOLERANCIA_FUTURO = timedelta(minutes=1)
# Backup diário: 24 h mais 2 h de folga para a execução atrasar ou demorar (RNF-24).
PRAZO_BACKUP = timedelta(hours=26)
# E-mail que falhou é tentado de novo a cada ciclo, até 24 h depois do evento.
PRAZO_REENVIO_EMAIL = timedelta(hours=24)


class Componente(StrEnum):
    SITE = "site"
    BANCO = "banco"
    BACKUP = "backup"


class TipoEvento(StrEnum):
    FALHA = "falha"
    RECUPERACAO = "recuperacao"


class EstadoGeral(StrEnum):
    NORMAL = "normal"
    FALHA = "falha"
    # Previsto no contrato v0; nenhuma regra o define numa VPS, então o servidor nunca o usa.
    REPOUSO = "repouso"
    DESCONHECIDO = "desconhecido"
    NAO_CONFIGURADO = "nao_configurado"
    INDISPONIVEL = "indisponivel"


@dataclass(frozen=True, slots=True)
class _Textos:
    falhas_para_abrir: int
    falha: str
    recuperacao: str
    assunto_falha: str
    assunto_recuperacao: str


# Site e banco esperam 2 falhas seguidas (2 minutos), para um soluço não virar alerta.
# O backup abre na primeira: a cópia roda uma vez por dia.
_TEXTOS = {
    Componente.SITE: _Textos(
        2, "Site fora do ar", "Site funcionando de novo.", "site fora do ar", "site"
    ),
    Componente.BANCO: _Textos(
        2,
        "Banco de dados inacessível",
        "Banco de dados funcionando de novo.",
        "banco de dados inacessível",
        "banco de dados",
    ),
    Componente.BACKUP: _Textos(
        1,
        "Falha na cópia de segurança",
        "Cópia de segurança funcionando de novo.",
        "cópia de segurança",
        "cópia de segurança",
    ),
}


@dataclass(frozen=True, slots=True)
class Evento:
    id: UUID
    tipo: TipoEvento
    componente: Componente
    ocorrido_em: datetime
    descricao: str
    email_enviado: bool = False

    def com_email_enviado(self) -> Evento:
        return replace(self, email_enviado=True)

    @property
    def assunto(self) -> str:
        textos = _TEXTOS[self.componente]
        if self.tipo is TipoEvento.FALHA:
            return f"[Dogmania] Falha: {textos.assunto_falha}"
        return f"[Dogmania] Recuperado: {textos.assunto_recuperacao}"


@dataclass(frozen=True, slots=True)
class Situacao:
    """Estado de um componente entre uma verificação e outra."""

    componente: Componente
    iniciada_em: datetime
    em_falha: bool = False
    falhas_seguidas: int = 0
    desde: datetime | None = None
    verificado_em: datetime | None = None

    @classmethod
    def nova(cls, componente: Componente, agora: datetime) -> Situacao:
        return cls(componente=componente, iniciada_em=agora)

    def registrar(self, ok: bool, detalhe: str, agora: datetime) -> tuple[Situacao, Evento | None]:
        textos = _TEXTOS[self.componente]
        if ok:
            limpa = replace(
                self, em_falha=False, falhas_seguidas=0, desde=None, verificado_em=agora
            )
            if not self.em_falha:
                return limpa, None
            return limpa, self._evento(TipoEvento.RECUPERACAO, textos.recuperacao, agora)
        falhas = self.falhas_seguidas + 1
        if self.em_falha or falhas < textos.falhas_para_abrir:
            return replace(self, falhas_seguidas=falhas, verificado_em=agora), None
        aberta = replace(
            self, em_falha=True, falhas_seguidas=falhas, desde=agora, verificado_em=agora
        )
        return aberta, self._evento(TipoEvento.FALHA, f"{textos.falha}: {detalhe}", agora)

    def _evento(self, tipo: TipoEvento, descricao: str, agora: datetime) -> Evento:
        return Evento(uuid4(), tipo, self.componente, agora, descricao)


@dataclass(frozen=True, slots=True)
class ExecucaoBackup:
    iniciado_em: datetime
    terminado_em: datetime | None
    sucesso: bool
    detalhe: str


@dataclass(frozen=True, slots=True)
class InfoBackup:
    ultima: ExecucaoBackup | None
    ultimo_sucesso: datetime | None


def avaliar_backup(info: InfoBackup, agora: datetime, desde: datetime) -> tuple[bool, str]:
    """``desde``: quando o monitor começou a olhar o backup (conta se nunca houve cópia)."""
    if info.ultima is not None and not info.ultima.sucesso:
        return False, f"a última cópia falhou ({info.ultima.detalhe})."
    if agora - (info.ultimo_sucesso or desde) > PRAZO_BACKUP:
        return False, "nenhuma cópia concluída nas últimas 26 horas."
    return True, ""


def estado_geral(
    situacoes: list[Situacao], agora: datetime, email_configurado: bool
) -> tuple[EstadoGeral, datetime | None]:
    """O estado vale pela verificação mais antiga entre os componentes."""
    verificacoes = [s.verificado_em for s in situacoes]
    if not situacoes or None in verificacoes:
        return EstadoGeral.DESCONHECIDO, None
    verificado_em = min(v for v in verificacoes if v is not None)
    if agora - verificado_em > VERIFICACAO_VALIDA or verificado_em - agora > TOLERANCIA_FUTURO:
        return EstadoGeral.INDISPONIVEL, verificado_em
    if any(s.em_falha for s in situacoes):
        return EstadoGeral.FALHA, verificado_em
    if not email_configurado:
        return EstadoGeral.NAO_CONFIGURADO, verificado_em
    return EstadoGeral.NORMAL, verificado_em
