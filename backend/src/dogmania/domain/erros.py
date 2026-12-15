"""Exceções de domínio. Nenhuma delas carrega dados sensíveis."""


class ErroDeDominio(Exception):
    """Base de todas as exceções de regra de negócio."""


class ValorInvalido(ErroDeDominio):
    """Um valor de entrada viola uma regra (RN-05 a RN-14). Informa o campo para a tela."""

    def __init__(self, campo: str, mensagem: str) -> None:
        super().__init__(f"{campo}: {mensagem}")
        self.campo = campo
        self.mensagem = mensagem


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
