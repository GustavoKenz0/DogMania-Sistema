"""Exceções de domínio. Nenhuma delas carrega dados sensíveis."""

from __future__ import annotations

from collections.abc import Sequence


class ErroDeDominio(Exception):
    """Base de todas as exceções de regra de negócio."""


class ValorInvalido(ErroDeDominio):
    """Um valor de entrada viola uma regra (RN-05 a RN-14). Informa o campo para a tela."""

    def __init__(self, campo: str, mensagem: str) -> None:
        super().__init__(f"{campo}: {mensagem}")
        self.campo = campo
        self.mensagem = mensagem


class DadosInvalidos(ErroDeDominio):
    """Vários campos inválidos no mesmo envio: a tela mostra cada erro no seu campo."""

    def __init__(self, erros: Sequence[ValorInvalido]) -> None:
        super().__init__("; ".join(str(e) for e in erros))
        self.erros = tuple(erros)


class RegraVioladaError(ErroDeDominio):
    """Uma operação válida em formato viola uma regra do estado atual (ex.: nome repetido)."""

    def __init__(self, codigo: str, mensagem: str) -> None:
        super().__init__(mensagem)
        self.codigo = codigo
        self.mensagem = mensagem


class ItemNaoEncontrado(ErroDeDominio):
    """O item pedido não existe (ou não está visível para quem pediu)."""

    def __init__(self, tipo: str) -> None:
        super().__init__(f"{tipo} não encontrado")
        self.tipo = tipo
