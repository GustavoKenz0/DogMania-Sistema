"""F15 — GET /api/admin/alertas (caixa preta · Lote 3 · RN-40 · ADR-010)."""

from __future__ import annotations

from datetime import timedelta
from uuid import uuid4

import pytest

from dogmania.adapters.outbound.memoria import (
    EstadoLocalEmMemoria,
    NotificadorEmailEmMemoria,
    RelogioFixo,
    SondaSiteFalsa,
)
from dogmania.application.use_cases.monitoramento import VerificarSistema
from dogmania.domain.monitoramento import (
    Componente,
    Evento,
    ExecucaoBackup,
    Situacao,
    TipoEvento,
)
from tests.contract.conftest import Ambiente
from tests.fabricas import AGORA

ROTA = "/api/admin/alertas"


@pytest.fixture
def admin(ambiente: Ambiente) -> Ambiente:
    ambiente.cliente.cookies.set("dogmania_sessao", ambiente.token)
    return ambiente


def verificar_tudo(amb: Ambiente, minutos_atras: int = 1) -> None:
    quando = AGORA - timedelta(minutes=minutos_atras)
    for componente in Componente:
        situacao, _ = Situacao.nova(componente, quando).registrar(True, "", quando)
        amb.banco.monitoramento.situacoes_guardadas[componente] = situacao


def evento(tipo: TipoEvento, minutos_atras: int, enviado: bool = True) -> Evento:
    return Evento(
        id=uuid4(),
        tipo=tipo,
        componente=Componente.SITE,
        ocorrido_em=AGORA - timedelta(minutes=minutos_atras),
        descricao="Site fora do ar: A página inicial respondeu 502.",
        email_enviado=enviado,
    )


def test_sem_sessao(ambiente: Ambiente) -> None:
    assert ambiente.cliente.get(ROTA).status_code == 401


@pytest.mark.parametrize("metodo", ["post", "put", "patch", "delete"])
def test_so_leitura(admin: Ambiente, metodo: str) -> None:
    assert getattr(admin.cliente, metodo)(ROTA).status_code == 405


def test_sem_verificacao_e_desconhecido(admin: Ambiente) -> None:
    resposta = admin.cliente.get(ROTA)
    assert resposta.status_code == 200, resposta.text
    assert resposta.json() == {"estado": "desconhecido", "verificado_em": None, "eventos": []}


def test_forma_do_contrato(admin: Ambiente) -> None:
    verificar_tudo(admin)
    falha = evento(TipoEvento.FALHA, 30, enviado=False)
    volta = evento(TipoEvento.RECUPERACAO, 10)
    admin.banco.monitoramento.eventos.extend([falha, volta])
    corpo = admin.cliente.get(ROTA).json()
    # Ambiente de teste sem e-mail configurado: falhas não seriam avisadas.
    assert corpo["estado"] == "nao_configurado"
    assert corpo["verificado_em"] == "2026-12-15T11:59:00Z"
    assert corpo["eventos"] == [
        {
            "id": str(volta.id),
            "tipo": "recuperacao",
            "componente": "site",
            "ocorrido_em": "2026-12-15T11:50:00Z",
            "descricao": volta.descricao,
            "email_enviado": True,
        },
        {
            "id": str(falha.id),
            "tipo": "falha",
            "componente": "site",
            "ocorrido_em": "2026-12-15T11:30:00Z",
            "descricao": falha.descricao,
            "email_enviado": False,
        },
    ]


def test_ate_30_eventos(admin: Ambiente) -> None:
    verificar_tudo(admin)
    admin.banco.monitoramento.eventos.extend(evento(TipoEvento.FALHA, m) for m in range(40))
    assert len(admin.cliente.get(ROTA).json()["eventos"]) == 30


def test_monitor_parado_fica_indisponivel(admin: Ambiente) -> None:
    verificar_tudo(admin, minutos_atras=6)
    assert admin.cliente.get(ROTA).json()["estado"] == "indisponivel"


def test_resposta_nao_expoe_destinatario_nem_detalhe_interno(admin: Ambiente) -> None:
    # Eventos gerados pelo próprio monitor, com e-mail configurado.
    monitor = admin.banco.monitoramento
    monitor.execucoes.append(ExecucaoBackup(AGORA, AGORA, False, "pg_dump falhou"))
    site = SondaSiteFalsa()
    site.falhar("O catálogo respondeu 503.")
    VerificarSistema(
        monitor,
        site,
        NotificadorEmailEmMemoria(),
        RelogioFixo(AGORA),
        "dono@exemplo.com",
        EstadoLocalEmMemoria(),
    ).executar()
    texto = admin.cliente.get(ROTA).text
    assert "pg_dump falhou" in texto
    for proibido in ("@", "smtp", "senha", "restic", "postgresql"):
        assert proibido not in texto.lower()


def test_banco_fora_nao_parece_normal(admin: Ambiente) -> None:
    admin.banco.monitoramento.indisponivel = True
    assert admin.cliente.get(ROTA).status_code == 503
