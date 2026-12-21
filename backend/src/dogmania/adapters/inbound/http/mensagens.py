"""Mensagens em português para os erros de formato que o Pydantic encontra (RNF-29, ADR-008)."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

PADRAO = "valor inválido."

_OBRIGATORIO = "é obrigatório."
_TEXTO = "precisa ser um texto."
_IDENTIFICADOR = "identificador inválido."
_OPCAO = "opção inválida."
_INTEIRO = "precisa ser um número inteiro."
_LOGICO = "precisa ser verdadeiro ou falso."
_DATA = "data inválida."
_OBJETO = "formato inválido."

_POR_TIPO: dict[str, str] = {
    "missing": _OBRIGATORIO,
    "union_tag_not_found": "informe o tipo: url ou arquivo.",
    "union_tag_invalid": "o tipo precisa ser url ou arquivo.",
    "string_type": _TEXTO,
    "string_unicode": "contém caractere inválido.",
    "string_pattern_mismatch": _OBJETO,
    "string_too_long": "pode ter no máximo {max_length} caracteres.",
    "string_too_short": "precisa ter pelo menos {min_length} caracteres.",
    "too_long": "pode ter no máximo {max_length} itens.",
    "uuid_type": _IDENTIFICADOR,
    "uuid_parsing": _IDENTIFICADOR,
    "enum": _OPCAO,
    "literal_error": _OPCAO,
    "extra_forbidden": "campo não reconhecido.",
    "int_type": _INTEIRO,
    "int_parsing": _INTEIRO,
    "int_parsing_size": _INTEIRO,
    "int_from_float": _INTEIRO,
    "bool_type": _LOGICO,
    "bool_parsing": _LOGICO,
    "greater_than_equal": "precisa ser no mínimo {ge}.",
    "less_than_equal": "pode ser no máximo {le}.",
    "datetime_type": _DATA,
    "datetime_parsing": _DATA,
    "datetime_from_date_parsing": _DATA,
    "json_invalid": "o conteúdo enviado não pôde ser lido.",
    "list_type": _OBJETO,
    "dict_type": _OBJETO,
    "model_type": _OBJETO,
    "model_attributes_type": _OBJETO,
}

_POR_CAMPO_E_TIPO: dict[tuple[str, str], str] = {
    ("preco", "string_pattern_mismatch"): "informe o preço em reais, com até duas casas decimais.",
}


def mensagem_de(erro: Mapping[str, Any], campo: str) -> str:
    """Nunca repassa o texto do Pydantic: tipo desconhecido vira a mensagem padrão."""
    tipo = str(erro.get("type", ""))
    modelo = _POR_CAMPO_E_TIPO.get((campo, tipo)) or _POR_TIPO.get(tipo, PADRAO)
    try:
        return modelo.format(**(erro.get("ctx") or {}))
    except KeyError:
        return PADRAO
