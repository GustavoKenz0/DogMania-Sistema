"""Monitor em memória e sonda de site controlável (testes e desenvolvimento sem banco)."""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime

from dogmania.application.ports.outbound.monitoramento import (
    EstadoLocal,
    EstadoLocalPort,
    MonitoramentoRepositoryPort,
    ResultadoSonda,
    SondaSitePort,
)
from dogmania.domain.monitoramento import (
    Componente,
    Evento,
    ExecucaoBackup,
    InfoBackup,
    Situacao,
)


class MonitoramentoEmMemoria(MonitoramentoRepositoryPort):
    def __init__(self) -> None:
        self.situacoes_guardadas: dict[Componente, Situacao] = {}
        self.eventos: list[Evento] = []
        self.execucoes: list[ExecucaoBackup] = []
        self.indisponivel = False

    def _verificar(self) -> None:
        if self.indisponivel:
            raise ConnectionError("monitoramento em memória marcado como indisponível")

    def situacoes(self) -> list[Situacao]:
        self._verificar()
        return list(self.situacoes_guardadas.values())

    def eventos_recentes(self, limite: int) -> list[Evento]:
        self._verificar()
        return sorted(self.eventos, key=lambda e: (e.ocorrido_em, str(e.id)), reverse=True)[:limite]

    def info_backup(self) -> InfoBackup:
        self._verificar()
        ultima = max(self.execucoes, key=lambda e: e.iniciado_em, default=None)
        sucessos = [e.terminado_em or e.iniciado_em for e in self.execucoes if e.sucesso]
        return InfoBackup(ultima=ultima, ultimo_sucesso=max(sucessos, default=None))

    def eventos_sem_email(self, desde: datetime) -> list[Evento]:
        self._verificar()
        return [e for e in self.eventos if not e.email_enviado and e.ocorrido_em >= desde]

    def gravar(self, situacoes: list[Situacao], eventos: list[Evento]) -> None:
        self._verificar()
        self.situacoes_guardadas = {s.componente: replace(s) for s in situacoes}
        por_id = {e.id: i for i, e in enumerate(self.eventos)}
        for evento in eventos:
            if evento.id in por_id:
                self.eventos[por_id[evento.id]] = evento
            else:
                self.eventos.append(evento)


class EstadoLocalEmMemoria(EstadoLocalPort):
    def __init__(self) -> None:
        self.estado: EstadoLocal | None = None

    def ler(self) -> EstadoLocal | None:
        return self.estado

    def guardar(self, estado: EstadoLocal) -> None:
        self.estado = estado


class SondaSiteFalsa(SondaSitePort):
    def __init__(self) -> None:
        self._detalhe: str | None = None

    def falhar(self, detalhe: str) -> None:
        self._detalhe = detalhe

    def voltar(self) -> None:
        self._detalhe = None

    def verificar(self) -> ResultadoSonda:
        if self._detalhe is None:
            return ResultadoSonda(True)
        return ResultadoSonda(False, self._detalhe)
