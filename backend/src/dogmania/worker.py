"""``python -m dogmania.worker``: tarefas agendadas (ADR-001, ADR-009).

Hoje só o expurgo da auditoria após 14 dias (RN-38): ao subir e depois a cada hora. Uma falha
(banco fora do ar) não derruba o processo: fica no log e tenta de novo em 5 minutos.

O arquivo de batimento guarda o último expurgo que deu certo; o healthcheck do Compose confere
se ele tem menos de 75 minutos. Uma falha passageira não muda o arquivo: só falhas seguidas por
mais de uma hora deixam o contêiner unhealthy.
"""

from __future__ import annotations

import logging
import signal
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import FrameType

from dogmania.bootstrap import montar_container
from dogmania.config.configuracoes import Configuracoes

log = logging.getLogger("dogmania.worker")

BATIMENTO_PADRAO = Path("/tmp/dogmania-worker-batimento")  # noqa: S108 — só o worker escreve


class Worker:
    intervalo = timedelta(hours=1)
    nova_tentativa = timedelta(minutes=5)

    def __init__(
        self,
        expurgar: Callable[[], int],
        batimento: Path,
        esperar: Callable[[float], bool],
        parar: threading.Event,
    ) -> None:
        """``esperar(segundos)`` devolve ``True`` quando é para parar."""
        self._expurgar = expurgar
        self._batimento = batimento
        self._esperar = esperar
        self._parar = parar

    def _bater(self) -> None:
        agora = datetime.now(UTC).isoformat()
        try:
            self._batimento.write_text(f"ok {agora}\n", encoding="utf-8")
        except OSError:
            log.warning("não foi possível gravar o batimento em %s", self._batimento)

    def rodar(self) -> None:
        while not self._parar.is_set():
            try:
                self._expurgar()
            except Exception:
                log.exception("expurgo da auditoria falhou; nova tentativa em 5 minutos")
                espera = self.nova_tentativa
            else:
                self._bater()
                espera = self.intervalo
            if self._esperar(espera.total_seconds()):
                return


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
    Worker(container.expurgar_auditoria.executar, BATIMENTO_PADRAO, parar.wait, parar).rodar()


if __name__ == "__main__":
    main()
