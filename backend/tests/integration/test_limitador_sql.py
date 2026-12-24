"""Limite de tentativas no banco (RF-COM-03, ADR-012): igual ao da memória, mas compartilhado."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image
from pydantic import SecretStr
from sqlalchemy import Engine, func, select

from dogmania.adapters.outbound.memoria import LimitadorTentativasEmMemoria
from dogmania.adapters.outbound.sqlalchemy.limitador import RETENCAO, LimitadorTentativasSql
from dogmania.adapters.outbound.sqlalchemy.tabelas import tentativas
from dogmania.application.ports.outbound.acesso import JanelaLimite, LimitadorTentativasPort
from dogmania.application.use_cases.produtos import CHAVE_ENVIOS_LOJA, LIMITE_ENVIOS_LOJA
from dogmania.bootstrap import montar_container
from dogmania.config.configuracoes import Configuracoes
from tests.fabricas import ADMIN

AGORA = datetime(2026, 12, 22, 12, 0, tzinfo=UTC)
REGRA = JanelaLimite(3, timedelta(minutes=5))


@pytest.fixture(params=["sql", "memoria"])
def limitador(request: pytest.FixtureRequest) -> LimitadorTentativasPort:
    if request.param == "memoria":
        return LimitadorTentativasEmMemoria()
    return LimitadorTentativasSql(request.getfixturevalue("banco_limpo"))


def test_janela_deslizante(limitador: LimitadorTentativasPort) -> None:
    for minuto in range(3):
        assert limitador.espera("ip:a", REGRA, AGORA) is None
        limitador.registrar("ip:a", REGRA, AGORA + timedelta(minutes=minuto))
    aos_3 = AGORA + timedelta(minutes=3)
    assert limitador.espera("ip:a", REGRA, aos_3) == timedelta(minutes=2)
    assert limitador.espera("ip:b", REGRA, aos_3) is None
    assert limitador.espera("ip:a", REGRA, AGORA + timedelta(minutes=5)) is None


def test_limpar_libera_so_a_chave(limitador: LimitadorTentativasPort) -> None:
    for chave in ("a", "b"):
        for _ in range(3):
            limitador.registrar(chave, REGRA, AGORA)
    limitador.limpar("a")
    assert limitador.espera("a", REGRA, AGORA) is None
    assert limitador.espera("b", REGRA, AGORA) == REGRA.janela


def test_instancias_diferentes_dividem_a_contagem(banco_limpo: Engine) -> None:
    for _ in range(3):
        LimitadorTentativasSql(banco_limpo).registrar("ip:a", REGRA, AGORA)
    assert LimitadorTentativasSql(banco_limpo).espera("ip:a", REGRA, AGORA) == REGRA.janela


def test_teto_mensal_sobrevive_a_limpeza_diaria(banco_limpo: Engine) -> None:
    """ADR-013 2.5: um login não pode apagar a contagem dos envios do mês."""
    limitador = LimitadorTentativasSql(banco_limpo, chaves_longas=["imagem:loja"])
    mes = JanelaLimite(2, timedelta(days=31))
    for dia in (0, 10):
        limitador.registrar("imagem:loja", mes, AGORA + timedelta(days=dia))
    limitador.registrar("ip:a", REGRA, AGORA + timedelta(days=20))
    aos_20 = AGORA + timedelta(days=20)
    assert limitador.espera("imagem:loja", mes, aos_20) == timedelta(days=11)
    limitador.registrar("imagem:loja", mes, AGORA + timedelta(days=40))
    with banco_limpo.connect() as conexao:
        # Saíram o envio do dia 0 e o login do dia 20: ninguém guarda contagem além da janela.
        assert conexao.execute(select(func.count()).select_from(tentativas)).scalar() == 2


def test_envio_de_foto_com_o_banco_conta_no_teto(banco_limpo: Engine, tmp_path: Path) -> None:
    """A montagem de produção declara a chave longa; sem isso, todo envio falharia."""
    url = banco_limpo.url.render_as_string(hide_password=False)
    container = montar_container(
        Configuracoes(ambiente="teste", database_url=SecretStr(url), diretorio_imagens=tmp_path)
    )
    foto = BytesIO()
    Image.new("RGB", (5, 5)).save(foto, "PNG")
    container.enviar_imagem.executar(ADMIN, foto.getvalue())
    regra = JanelaLimite(1, LIMITE_ENVIOS_LOJA.janela)
    limitador = LimitadorTentativasSql(banco_limpo)
    assert limitador.espera(CHAVE_ENVIOS_LOJA, regra, datetime.now(UTC)) is not None


def test_janela_longa_sem_declarar_a_chave_e_erro(banco_limpo: Engine) -> None:
    with pytest.raises(ValueError, match="chaves_longas"):
        LimitadorTentativasSql(banco_limpo).registrar(
            "x", JanelaLimite(1, RETENCAO + timedelta(seconds=1)), AGORA
        )


def test_guarda_so_o_resumo_e_apaga_o_antigo(banco_limpo: Engine) -> None:
    limitador = LimitadorTentativasSql(banco_limpo)
    limitador.registrar("email:pessoa@exemplo.com", REGRA, AGORA)
    limitador.registrar("outra", REGRA, AGORA + RETENCAO + timedelta(seconds=1))
    with banco_limpo.connect() as conexao:
        assert conexao.execute(select(func.count()).select_from(tentativas)).scalar() == 1
        assert "exemplo" not in str(conexao.execute(select(tentativas.c.chave)).scalars().all())
