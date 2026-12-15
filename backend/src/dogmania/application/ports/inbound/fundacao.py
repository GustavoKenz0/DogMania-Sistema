from __future__ import annotations

from abc import ABC, abstractmethod
from enum import StrEnum

from dogmania.config.loja import DadosLoja


class EstadoProntidao(StrEnum):
    PRONTO = "pronto"
    INDISPONIVEL = "indisponivel"


class ObterDadosLojaPort(ABC):
    @abstractmethod
    def executar(self) -> DadosLoja: ...


class VerificarProntidaoPort(ABC):
    """F18: "serviço respondendo" (live) é diferente de "catálogo pronto" (ready)."""

    @abstractmethod
    def executar(self) -> EstadoProntidao: ...
