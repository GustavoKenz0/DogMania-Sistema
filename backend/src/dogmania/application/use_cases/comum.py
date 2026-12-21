"""Apoio comum aos casos de uso."""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterator
from contextlib import contextmanager

from dogmania.application.erros import MuitasTentativas, ServicoIndisponivel
from dogmania.application.ports.outbound.acesso import JanelaLimite, LimitadorTentativasPort
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.domain.erros import ErroDeDominio
from dogmania.domain.valores import ImagemProduto

log = logging.getLogger(__name__)


@contextmanager
def infraestrutura(operacao: str) -> Iterator[None]:
    """Falha de banco ou disco vira ``ServicoIndisponivel`` (503): a tela mostra "indisponível",
    nunca um sucesso nem uma lista vazia. Erros de regra passam como estão."""
    try:
        yield
    except ErroDeDominio:
        raise
    except Exception as erro:
        log.warning("%s: falha de infraestrutura", operacao, exc_info=True)
        raise ServicoIndisponivel from erro


def barrar_se_excedeu(
    limitador: LimitadorTentativasPort, chave: str, regra: JanelaLimite, relogio: RelogioPort
) -> None:
    espera = limitador.espera(chave, regra, relogio.agora())
    if espera is not None:
        raise MuitasTentativas(espera)


def endereco_da_imagem(imagem: ImagemProduto, url_publica: Callable[[str], str]) -> str:
    """Endereço para exibir; vazio se o valor guardado é inválido (ADR-008 2.1)."""
    if not imagem.valida:
        return ""
    return url_publica(imagem.chave) if imagem.chave else (imagem.url or "")
