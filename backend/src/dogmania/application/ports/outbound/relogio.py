from abc import ABC, abstractmethod
from datetime import datetime


class RelogioPort(ABC):
    """Fonte da hora atual (sempre com fuso, UTC). Controlável nos testes (expurgo, sessão)."""

    @abstractmethod
    def agora(self) -> datetime: ...
