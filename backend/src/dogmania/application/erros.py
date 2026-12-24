"""Erros dos casos de uso que não são regra de negócio (acesso e infraestrutura)."""

from __future__ import annotations

from datetime import timedelta


class CredenciaisInvalidas(Exception):
    """Senha errada, conta inexistente ou inativa: um só erro, para não revelar a conta."""


class MuitasTentativas(Exception):
    """Limite de tentativas atingido (RF-COM-03, RNF-14). ``espera`` vira ``Retry-After``."""

    def __init__(self, espera: timedelta) -> None:
        super().__init__("muitas tentativas")
        self.espera = espera


class TetoMensalDeFotos(MuitasTentativas):
    """A loja chegou ao teto de envios do mês (ADR-013 2.5). A espera é de dias, não de minutos."""


class ArquivoGrande(Exception):
    """Imagem acima de 5 MB (RN-14). Vira 413."""


class LinkInvalido(Exception):
    """Link de recuperação inexistente, já usado, vencido ou de conta inativa."""


class ServicoIndisponivel(Exception):
    """Falha de infraestrutura: nunca deve parecer senha errada nem sucesso (F07, F17)."""


class CatalogoIndisponivel(ServicoIndisponivel):
    """Falha ao consultar o catálogo público: nunca vira lista vazia nem "não encontrado"
    (RF-CLI-09). Mensagem própria para o visitante (ADR-004)."""
