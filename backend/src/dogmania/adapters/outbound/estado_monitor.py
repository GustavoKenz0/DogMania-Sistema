"""Estado do monitor num arquivo local do worker (F15 · RN-40 · ADR-010, 2.2).

Com o banco fora do ar, é o que impede um worker reiniciado de repetir o e-mail de um alerta já
aberto e de perder os eventos ainda não gravados. Sem senha nem endereço: só o que o painel mostra.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime
from pathlib import Path
from typing import Any
from uuid import UUID

from dogmania.application.ports.outbound.monitoramento import EstadoLocal, EstadoLocalPort
from dogmania.domain.monitoramento import Componente, Evento, Situacao, TipoEvento

log = logging.getLogger(__name__)


def _data(valor: str | None) -> datetime | None:
    return None if valor is None else datetime.fromisoformat(valor)


def _texto(valor: datetime | None) -> str | None:
    return None if valor is None else valor.isoformat()


def _situacao(d: dict[str, Any]) -> Situacao:
    return Situacao(
        componente=Componente(d["componente"]),
        iniciada_em=datetime.fromisoformat(d["iniciada_em"]),
        em_falha=bool(d["em_falha"]),
        falhas_seguidas=int(d["falhas_seguidas"]),
        desde=_data(d["desde"]),
        verificado_em=_data(d["verificado_em"]),
    )


def _evento(d: dict[str, Any]) -> Evento:
    return Evento(
        id=UUID(d["id"]),
        tipo=TipoEvento(d["tipo"]),
        componente=Componente(d["componente"]),
        ocorrido_em=datetime.fromisoformat(d["ocorrido_em"]),
        descricao=str(d["descricao"]),
        email_enviado=bool(d["email_enviado"]),
    )


class EstadoLocalEmArquivo(EstadoLocalPort):
    def __init__(self, arquivo: Path) -> None:
        self._arquivo = arquivo

    def ler(self) -> EstadoLocal | None:
        try:
            dados = json.loads(self._arquivo.read_text(encoding="utf-8"))
            return EstadoLocal(
                [_situacao(s) for s in dados["situacoes"]],
                [_evento(e) for e in dados["pendentes"]],
            )
        except FileNotFoundError:
            return None
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            log.warning("monitor: estado local ilegível; segue sem ele", exc_info=True)
            return None

    def guardar(self, estado: EstadoLocal) -> None:
        dados = {
            "situacoes": [
                {
                    "componente": s.componente.value,
                    "iniciada_em": s.iniciada_em.isoformat(),
                    "em_falha": s.em_falha,
                    "falhas_seguidas": s.falhas_seguidas,
                    "desde": _texto(s.desde),
                    "verificado_em": _texto(s.verificado_em),
                }
                for s in estado.situacoes
            ],
            "pendentes": [
                {
                    "id": str(e.id),
                    "tipo": e.tipo.value,
                    "componente": e.componente.value,
                    "ocorrido_em": e.ocorrido_em.isoformat(),
                    "descricao": e.descricao,
                    "email_enviado": e.email_enviado,
                }
                for e in estado.pendentes
            ],
        }
        temporario = self._arquivo.with_suffix(".tmp")
        try:
            temporario.write_text(json.dumps(dados, ensure_ascii=False), encoding="utf-8")
            os.replace(temporario, self._arquivo)  # troca atômica: nunca fica pela metade
        except OSError:
            log.warning("monitor: não foi possível guardar o estado local", exc_info=True)
