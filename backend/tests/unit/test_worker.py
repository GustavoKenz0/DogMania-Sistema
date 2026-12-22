"""Worker: agenda das tarefas, batimento e integração com o Compose (ADR-009 e ADR-010)."""

from __future__ import annotations

import threading
from datetime import timedelta
from pathlib import Path

import pytest

from dogmania.adapters.outbound.memoria import ConsultaAuditoriaEmMemoria, RelogioFixo
from dogmania.adapters.outbound.memoria.banco import BancoEmMemoria
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.use_cases.auditoria import ExpurgarAuditoria
from dogmania.bootstrap import montar_container_em_memoria
from dogmania.config.configuracoes import Configuracoes
from dogmania.domain.auditoria import (
    RETENCAO_AUDITORIA,
    AcaoAuditoria,
    RegistroAuditoria,
    TipoItemAuditoria,
)
from dogmania.worker import PASTA_BATIMENTO, Tarefa, Worker, main, tarefas_do_container
from tests.fabricas import ADMIN, AGORA


class Relogio:
    """Relógio monotônico falso: ``esperar`` avança o tempo e decide quando parar."""

    def __init__(self, ate: float) -> None:
        self.agora = 0.0
        self.ate = ate
        self.esperas: list[float] = []

    def esperar(self, segundos: float) -> bool:
        self.esperas.append(segundos)
        self.agora += segundos
        return self.agora >= self.ate


def tarefa(nome: str, chamadas: list[str], minutos: int, falhas: int = 0) -> Tarefa:
    restantes = [falhas]

    def executar() -> None:
        chamadas.append(nome)
        if restantes[0]:
            restantes[0] -= 1
            raise ServicoIndisponivel

    return Tarefa(nome, executar, timedelta(minutes=minutos), timedelta(minutes=1))


def test_cada_tarefa_ao_subir_e_no_seu_intervalo(tmp_path: Path) -> None:
    chamadas: list[str] = []
    relogio = Relogio(ate=60 * 60)
    tarefas = [tarefa("monitor", chamadas, 1), tarefa("expurgo", chamadas, 60)]
    Worker(tarefas, tmp_path, relogio.esperar, threading.Event(), lambda: relogio.agora).rodar()
    assert chamadas[:2] == ["monitor", "expurgo"]
    assert chamadas.count("monitor") == 60
    assert chamadas.count("expurgo") == 1
    assert set(relogio.esperas) == {60.0}
    for nome in ("monitor", "expurgo"):
        texto = (tmp_path / f"dogmania-worker-{nome}").read_text(encoding="utf-8")
        assert texto.startswith("ok ")


def test_falha_tenta_de_novo_mais_cedo_e_nao_bate(tmp_path: Path) -> None:
    chamadas: list[str] = []
    relogio = Relogio(ate=61)
    batimento = tmp_path / "dogmania-worker-expurgo"
    existia: list[bool] = []

    def esperar(segundos: float) -> bool:
        existia.append(batimento.exists())
        return relogio.esperar(segundos)

    tarefas = [tarefa("expurgo", chamadas, 60, falhas=1)]
    Worker(tarefas, tmp_path, esperar, threading.Event(), lambda: relogio.agora).rodar()
    assert chamadas == ["expurgo", "expurgo"]
    assert relogio.esperas == [60.0, 3600.0]  # nova tentativa em 1 minuto, depois 1 hora
    assert existia == [False, True]  # a falha não conta como batimento
    assert batimento.exists()


def test_batimento_que_nao_grava_nao_derruba_o_worker(tmp_path: Path) -> None:
    chamadas: list[str] = []
    relogio = Relogio(ate=120)
    pasta = tmp_path / "nao-existe"
    Worker(
        [tarefa("monitor", chamadas, 1)],
        pasta,
        relogio.esperar,
        threading.Event(),
        lambda: relogio.agora,
    ).rodar()
    assert chamadas == ["monitor", "monitor"]


def test_para_quando_pedem(tmp_path: Path) -> None:
    parar = threading.Event()
    parar.set()
    chamadas: list[str] = []
    Worker([tarefa("monitor", chamadas, 1)], tmp_path, parar.wait, parar).rodar()
    assert chamadas == []


def test_expurgo_com_relogio_14_dias_a_frente(tmp_path: Path) -> None:
    banco = BancoEmMemoria()
    antigo = RegistroAuditoria.de(
        ADMIN, AcaoAuditoria.EDICAO, TipoItemAuditoria.PRODUTO, ADMIN.conta_id, "x", AGORA
    )
    recente = RegistroAuditoria.de(
        ADMIN,
        AcaoAuditoria.EDICAO,
        TipoItemAuditoria.PRODUTO,
        ADMIN.conta_id,
        "y",
        AGORA + timedelta(days=3),
    )
    banco.auditoria.extend([antigo, recente])
    relogio = RelogioFixo(AGORA + RETENCAO_AUDITORIA + timedelta(days=1))
    expurgar = ExpurgarAuditoria(ConsultaAuditoriaEmMemoria(banco), relogio)
    tarefas = [Tarefa("expurgo", expurgar.executar, timedelta(hours=1), timedelta(minutes=5))]
    Worker(tarefas, tmp_path, lambda _: True, threading.Event()).rodar()
    assert banco.auditoria == [recente]


def test_tarefas_do_container() -> None:
    container = montar_container_em_memoria(Configuracoes(ambiente="teste"))
    tarefas = {t.nome: t for t in tarefas_do_container(container)}
    assert tarefas["monitor"].intervalo == timedelta(minutes=1)
    assert tarefas["monitor"].nova_tentativa == timedelta(minutes=1)
    assert tarefas["monitor"].executar == container.verificar_sistema.executar
    assert tarefas["expurgo"].executar == container.expurgar_auditoria.executar
    assert tarefas["expurgo"].intervalo == timedelta(hours=1)
    assert tarefas["expurgo"].nova_tentativa == timedelta(minutes=5)


def test_compose_sobe_o_worker_com_healthcheck() -> None:
    compose = (Path(__file__).parents[3] / "docker-compose.yml").read_text(encoding="utf-8")
    bloco = compose.split("\n  worker:\n", 1)[1].split("\n\n", 1)[0]
    assert 'command: ["python", "-m", "dogmania.worker"]' in bloco
    assert "DOGMANIA_DATABASE_URL:" in bloco
    assert "DOGMANIA_URL_SITE:" in bloco  # exigido em produção pelas configurações
    assert "DOGMANIA_URL_MONITORADA:" in bloco
    assert "DOGMANIA_EMAIL_ALERTAS:" in bloco and "DOGMANIA_SMTP_HOST:" in bloco
    assert f"'{PASTA_BATIMENTO.as_posix()}/dogmania-worker-'+n" in bloco
    assert "i('monitor')<300" in bloco and "i('expurgo')<4500" in bloco
    assert "condition: service_completed_successfully" in bloco
    assert "restart: unless-stopped" in bloco
    assert "DOGMANIA_DIRETORIO_WORKER: /var/lib/dogmania-worker" in bloco
    assert "- dados_worker:/var/lib/dogmania-worker" in bloco


def test_worker_sem_banco_nao_sobe(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DOGMANIA_DATABASE_URL", raising=False)
    with pytest.raises(SystemExit, match="DOGMANIA_DATABASE_URL"):
        main()
