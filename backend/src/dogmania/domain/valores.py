"""Value Objects do domínio. Os limites aqui são a fonte única usada também pela API e pela tela."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from enum import StrEnum
from urllib.parse import urlsplit

from dogmania.domain.erros import ValorInvalido

# Limites oficiais (regras de negócio v2 e requisitos funcionais v1.1).
NOME_PRODUTO_MIN = 2
NOME_PRODUTO_MAX = 150  # RN-06
DESCRICAO_MAX = 5_000  # RN-07
PRECO_MAXIMO = Decimal("500000.00")  # RN-08
SELO_MAX = 30  # RN-13
NOME_CATEGORIA_MIN = 2
NOME_CATEGORIA_MAX = 80  # mesmo limite da subcategoria (RF, seção de cadastro); ADR-002
NOME_SUBCATEGORIA_MIN = 2
NOME_SUBCATEGORIA_MAX = 80  # requisitos funcionais, cadastro de produto
URL_IMAGEM_MAX = 2_048  # requisitos funcionais, cadastro de produto
NOME_RESERVADO_TODOS = "todos"  # RN-09: Todos é filtro, não categoria

_CENTAVO = Decimal("0.01")
_CHAVE_SEGURA = re.compile(r"^[a-z0-9][a-z0-9_\-]*(/[a-z0-9][a-z0-9_\-]*)*\.(webp|jpg|jpeg|png)$")


def _problema_do_endereco(url: str) -> str | None:
    """RN-14 e ADR-008 2.2: HTTPS completo, sem credenciais nem caracteres que o navegador
    descarta ou troca (barra invertida, tab, quebra de linha)."""
    if not url:
        return "é obrigatória."
    if len(url) > URL_IMAGEM_MAX:
        return f"o endereço pode ter no máximo {URL_IMAGEM_MAX} caracteres."
    if "\\" in url or any(unicodedata.category(c) == "Cc" for c in url):
        return "o endereço tem caractere inválido."
    try:
        partes = urlsplit(url)
        _ = partes.port  # porta que não é número levanta ValueError
    except ValueError:
        return "use um endereço HTTPS completo."
    if partes.scheme != "https" or not partes.hostname or " " in partes.netloc:
        return "use um endereço HTTPS completo."
    if "@" in partes.netloc:
        return "o endereço não pode ter usuário nem senha."
    return None


def _texto_aparado(texto: str | None) -> str:
    return (texto or "").strip()


def _validar_tamanho(campo: str, texto: str, minimo: int, maximo: int) -> None:
    if not texto:
        raise ValorInvalido(campo, "é obrigatório.")
    if "\x00" in texto:  # o PostgreSQL não guarda
        raise ValorInvalido(campo, "contém caractere inválido.")
    if len(texto) < minimo:
        raise ValorInvalido(campo, f"precisa ter pelo menos {minimo} caracteres.")
    if len(texto) > maximo:
        raise ValorInvalido(campo, f"pode ter no máximo {maximo} caracteres.")


class Disponibilidade(StrEnum):
    """RN-18: um produto está sempre À venda ou Sem estoque."""

    A_VENDA = "a_venda"
    SEM_ESTOQUE = "sem_estoque"


@dataclass(frozen=True, slots=True)
class NomeProduto:
    valor: str

    def __init__(self, texto: str) -> None:
        aparado = _texto_aparado(texto)
        _validar_tamanho("nome", aparado, NOME_PRODUTO_MIN, NOME_PRODUTO_MAX)
        object.__setattr__(self, "valor", aparado)


@dataclass(frozen=True, slots=True)
class Descricao:
    valor: str

    def __init__(self, texto: str) -> None:
        aparado = _texto_aparado(texto)
        _validar_tamanho("descricao", aparado, 1, DESCRICAO_MAX)
        object.__setattr__(self, "valor", aparado)


@dataclass(frozen=True, slots=True)
class Preco:
    """RN-08: maior que zero, até 2 casas, até R$ 500.000,00, sem arredondar."""

    valor: Decimal

    def __init__(self, entrada: str | Decimal | int) -> None:
        if isinstance(entrada, float | bool):
            raise ValorInvalido("preco", "informe o preço como texto ou decimal exato.")
        try:
            decimal = Decimal(str(entrada).strip())
        except InvalidOperation as erro:
            raise ValorInvalido("preco", "não é um valor em reais válido.") from erro
        if not decimal.is_finite():
            raise ValorInvalido("preco", "não é um valor em reais válido.")
        if decimal <= 0:
            raise ValorInvalido("preco", "precisa ser maior que zero.")
        if decimal > PRECO_MAXIMO:
            raise ValorInvalido("preco", "pode ser no máximo R$ 500.000,00.")
        if decimal != decimal.quantize(_CENTAVO):
            raise ValorInvalido("preco", "pode ter no máximo duas casas decimais.")
        object.__setattr__(self, "valor", decimal.quantize(_CENTAVO))

    def em_reais(self) -> str:
        inteiro, centavos = f"{self.valor:.2f}".split(".")
        com_milhar = f"{int(inteiro):,}".replace(",", ".")
        return f"R$ {com_milhar},{centavos}"

    def __str__(self) -> str:
        return f"{self.valor:.2f}"


@dataclass(frozen=True, slots=True)
class Selo:
    """RN-13: texto curto opcional; não altera o preço."""

    valor: str

    def __init__(self, texto: str) -> None:
        aparado = _texto_aparado(texto)
        _validar_tamanho("selo", aparado, 1, SELO_MAX)
        object.__setattr__(self, "valor", aparado)

    @classmethod
    def opcional(cls, texto: str | None) -> Selo | None:
        aparado = _texto_aparado(texto)
        return cls(aparado) if aparado else None

    @property
    def em_promocao(self) -> bool:
        """RN-13a: produto "em promoção" é o que tem selo com "promo" (sem caixa e sem acento)."""
        return selo_em_promocao(self.valor)


TRECHO_PROMOCAO = "promo"


def selo_em_promocao(texto: str | None) -> bool:
    """Mesma regra do filtro SQL (dogmania_normalizar(selo) LIKE '%promo%')."""
    if not texto:
        return False
    decomposto = unicodedata.normalize("NFKD", texto.casefold())
    sem_acento = "".join(c for c in decomposto if not unicodedata.combining(c))
    return TRECHO_PROMOCAO in sem_acento


@dataclass(frozen=True, slots=True)
class NomeCategoria:
    """RN-10: obrigatório, único sem diferenciar caixa e diferente de "Todos"."""

    valor: str

    def __init__(self, texto: str) -> None:
        aparado = _texto_aparado(texto)
        _validar_tamanho("nome", aparado, NOME_CATEGORIA_MIN, NOME_CATEGORIA_MAX)
        if aparado.casefold() == NOME_RESERVADO_TODOS:
            raise ValorInvalido("nome", '"Todos" é reservado para o filtro do catálogo.')
        object.__setattr__(self, "valor", aparado)

    @property
    def chave(self) -> str:
        """Forma usada para comparar unicidade sem diferenciar maiúsculas e minúsculas."""
        return self.valor.casefold()


@dataclass(frozen=True, slots=True)
class NomeSubcategoria:
    valor: str

    def __init__(self, texto: str) -> None:
        aparado = _texto_aparado(texto)
        _validar_tamanho("nome", aparado, NOME_SUBCATEGORIA_MIN, NOME_SUBCATEGORIA_MAX)
        object.__setattr__(self, "valor", aparado)

    @property
    def chave(self) -> str:
        return self.valor.casefold()


@dataclass(frozen=True, slots=True)
class ImagemProduto:
    """RN-14: endereço HTTPS completo **ou** arquivo já armazenado (chave). Nunca os dois.

    O servidor nunca baixa a URL (ADR-001, contra SSRF); só valida o formato. A escrita usa
    ``por_url`` e ``armazenada``, que validam; a leitura do banco usa ``guardada``.
    """

    url: str | None
    chave: str | None

    @classmethod
    def por_url(cls, url: str) -> ImagemProduto:
        aparada = _texto_aparado(url)
        problema = _problema_do_endereco(aparada)
        if problema:
            raise ValorInvalido("imagem", problema)
        return cls(url=aparada, chave=None)

    @classmethod
    def guardada(cls, url: str | None, chave: str | None) -> ImagemProduto:
        """Reconstrói o que está no banco sem validar: um registro antigo inválido não pode
        derrubar a página inteira (ADR-008 2.1). Quem exibe confere ``valida``."""
        return cls(url=url, chave=chave)

    @property
    def valida(self) -> bool:
        if self.chave is not None:
            return self.url is None and _CHAVE_SEGURA.fullmatch(self.chave) is not None
        return _problema_do_endereco(self.url or "") is None

    @classmethod
    def armazenada(cls, chave: str) -> ImagemProduto:
        if not _CHAVE_SEGURA.fullmatch(chave or ""):
            raise ValorInvalido("imagem", "arquivo de imagem inválido.")
        return cls(url=None, chave=chave)
