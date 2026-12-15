"""Dados oficiais da loja num único módulo — RN-35."""

from dogmania.config.loja import DADOS_LOJA


def test_dados_oficiais_da_loja() -> None:
    assert DADOS_LOJA.endereco == "Av. Humaitá, 299 — Maringá/PR"
    assert DADOS_LOJA.cep == "87014-200"
    assert DADOS_LOJA.telefones == ("(44) 3225-0871", "(44) 3031-7871")
    assert DADOS_LOJA.whatsapp == "554499865542"
    assert DADOS_LOJA.instagram == "dogmaniamaringa"


def test_horario_de_sabado() -> None:
    sabado = [h for h in DADOS_LOJA.horarios if h.dia == "Sábado"]
    assert len(sabado) == 1
    assert (sabado[0].abre, sabado[0].fecha) == ("08:30", "13:00")


def test_dados_sao_imutaveis() -> None:
    import dataclasses

    import pytest

    with pytest.raises(dataclasses.FrozenInstanceError):
        DADOS_LOJA.cep = "00000-000"  # type: ignore[misc]
