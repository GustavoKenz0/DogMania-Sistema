"""``python -m dogmania.worker``: tarefas agendadas (ADR-001, ADR-009, ADR-010).

- Monitor (F15, RN-40): a cada minuto confere site, banco e backup, registra falhas e
  recuperações e avisa por e-mail sem repetir.
- Expurgo da auditoria após 14 dias (RN-38): ao subir e depois a cada hora.

Uma falha não derruba o processo: fica no log e a tarefa tenta de novo mais cedo. Cada tarefa
grava um arquivo de batimento quando dá certo; o healthcheck do Compose confere a idade de cada
um (monitor: 5 minutos; expurgo: 75 minutos).
"""

from __future__ import annotations

import logging
import signal
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import FrameType

from dogmania.bootstrap import Container, montar_container
from dogmania.config.configuracoes import Configuracoes

log = logging.getLogger("dogmania.worker")

PASTA_BATIMENTO = Path("/tmp")  # noqa: S108 — contêiner de processo único; só o worker escreve


@dataclass(frozen=True, slots=True)
class Tarefa:
    nome: str
    executar: Callable[[], object]
    intervalo: timedelta
    nova_tentativa: timedelta

    def batimento(self, pasta: Path) -> Path:
        return pasta / f"dogmania-worker-{self.nome}"


class Worker:
    """Roda cada tarefa ao subir e depois no seu intervalo. ``esperar(segundos)`` devolve
    ``True`` quando é para parar; ``relogio`` é monotônico (segundos)."""

    def __init__(
        self,
        tarefas: list[Tarefa],
        pasta_batimento: Path,
        esperar: Callable[[float], bool],
        parar: threading.Event,
        relogio: Callable[[], float] = time.monotonic,
    ) -> None:
        self._tarefas = tarefas
        self._pasta = pasta_batimento
        self._esperar = esperar
        self._parar = parar
        self._relogio = relogio

    def _bater(self, tarefa: Tarefa) -> None:
        agora = datetime.now(UTC).isoformat()
        try:
            tarefa.batimento(self._pasta).write_text(f"ok {agora}\n", encoding="utf-8")
        except OSError:
            log.warning("não foi possível gravar o batimento de %s", tarefa.nome)

    def _rodar(self, tarefa: Tarefa) -> timedelta:
        try:
            tarefa.executar()
        except Exception:
            log.exception(
                "tarefa %s falhou; nova tentativa em %s", tarefa.nome, tarefa.nova_tentativa
            )
            return tarefa.nova_tentativa
        self._bater(tarefa)
        return tarefa.intervalo

    def rodar(self) -> None:
        proximas = {t.nome: self._relogio() for t in self._tarefas}
        while not self._parar.is_set():
            for tarefa in self._tarefas:
                if self._relogio() >= proximas[tarefa.nome]:
                    proximas[tarefa.nome] = self._relogio() + self._rodar(tarefa).total_seconds()
            espera = max(0.0, min(proximas.values()) - self._relogio())
            if self._esperar(espera):
                return


def tarefas_do_container(container: Container) -> list[Tarefa]:
    return [
        Tarefa(
            "monitor",
            container.verificar_sistema.executar,
            timedelta(minutes=1),
            timedelta(minutes=1),
        ),
        Tarefa(
            "expurgo",
            container.expurgar_auditoria.executar,
            timedelta(hours=1),
            timedelta(minutes=5),
        ),
    ]


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    config = Configuracoes()
    if config.database_url is None:
        raise SystemExit("defina DOGMANIA_DATABASE_URL")
    container = montar_container(config)
    parar = threading.Event()

    def encerrar(_: int, __: FrameType | None) -> None:
        log.info("worker encerrando")
        parar.set()

    signal.signal(signal.SIGTERM, encerrar)
    signal.signal(signal.SIGINT, encerrar)
    log.info("worker iniciado")
    Worker(tarefas_do_container(container), PASTA_BATIMENTO, parar.wait, parar).rodar()


if __name__ == "__main__":
    main()
