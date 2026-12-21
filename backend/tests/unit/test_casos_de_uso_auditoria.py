"""F14 — consulta do histórico e expurgo de 14 dias (Lote 2C · RN-38 · ADR-009)."""

from __future__ import annotations

import threading
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID, uuid4

import pytest

from dogmania.adapters.outbound.memoria import (
    ArmazenamentoImagemEmMemoria,
    BancoEmMemoria,
    ConsultaAuditoriaEmMemoria,
    RelogioFixo,
    UnitOfWorkEmMemoria,
)
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.inbound.auditoria import ConsultaHistorico
from dogmania.application.ports.inbound.produtos import EntradaImagem, EntradaProduto
from dogmania.application.use_cases.auditoria import ConsultarHistorico, ExpurgarAuditoria
from dogmania.application.use_cases.categorias import GerirCategorias
from dogmania.application.use_cases.produtos import GerirProdutos
from dogmania.domain.auditoria import (
    RETENCAO_AUDITORIA,
    AcaoAuditoria,
    RegistroAuditoria,
    TipoItemAuditoria,
)
from dogmania.domain.erros import ValorInvalido
from dogmania.domain.taxonomia_inicial import id_categoria_inicial
from dogmania.domain.valores import Disponibilidade
from dogmania.worker import BATIMENTO_PADRAO, Worker, main
from tests.fabricas import ADMIN, AGORA


def registro(
    quando: datetime,
    acao: AcaoAuditoria = AcaoAuditoria.EDICAO,
    tipo: TipoItemAuditoria = TipoItemAuditoria.PRODUTO,
    item_id: UUID | None = None,
    nome: str = "Ração",
) -> RegistroAuditoria:
    return RegistroAuditoria.de(
        ADMIN, acao, tipo, item_id or uuid4(), nome, quando, antes={"a": 1}, depois={"a": 2}
    )


class Cenario:
    def __init__(self) -> None:
        self.banco = BancoEmMemoria.com_taxonomia_inicial()
        self.relogio = RelogioFixo(AGORA)
        consulta = ConsultaAuditoriaEmMemoria(self.banco)
        self.consultar = ConsultarHistorico(consulta, self.relogio)
        self.expurgar = ExpurgarAuditoria(consulta, self.relogio)

    def semear(self, *registros: RegistroAuditoria) -> None:
        self.banco.auditoria.extend(registros)


@pytest.fixture
def c() -> Cenario:
    return Cenario()


class TestConsulta:
    def test_mais_recentes_primeiro_com_paginacao(self, c: Cenario) -> None:
        c.semear(*(registro(AGORA - timedelta(hours=h)) for h in range(30)))
        pagina = c.consultar.executar(ConsultaHistorico(pagina=2))
        assert (pagina.total, pagina.pagina, pagina.tamanho, pagina.total_paginas) == (
            30,
            2,
            24,
            2,
        )
        assert [r.ocorrido_em for r in pagina.itens] == [
            AGORA - timedelta(hours=h) for h in range(24, 30)
        ]

    def test_mesmo_instante_tem_ordem_estavel(self, c: Cenario) -> None:
        c.semear(*(registro(AGORA) for _ in range(5)))
        ids = [r.id for r in c.consultar.executar(ConsultaHistorico()).itens]
        assert ids == sorted(ids, key=str, reverse=True)

    def test_filtros_por_periodo_acao_tipo_e_item(self, c: Cenario) -> None:
        cães = id_categoria_inicial("Cães")
        alvo = registro(
            AGORA - timedelta(days=2), AcaoAuditoria.EDICAO, TipoItemAuditoria.CATEGORIA, cães
        )
        c.semear(
            alvo,
            registro(AGORA - timedelta(days=2), AcaoAuditoria.CRIACAO, TipoItemAuditoria.CATEGORIA),
            registro(AGORA - timedelta(days=2), AcaoAuditoria.EDICAO, TipoItemAuditoria.PRODUTO),
            registro(AGORA - timedelta(days=5), AcaoAuditoria.EDICAO, TipoItemAuditoria.CATEGORIA),
        )
        consulta = ConsultaHistorico(
            inicio=AGORA - timedelta(days=3),
            fim=AGORA - timedelta(days=1),
            acao=AcaoAuditoria.EDICAO,
            tipo_item=TipoItemAuditoria.CATEGORIA,
        )
        assert [r.id for r in c.consultar.executar(consulta).itens] == [alvo.id]
        so_item = c.consultar.executar(ConsultaHistorico(item_id=cães))
        assert [r.id for r in so_item.itens] == [alvo.id]

    def test_inicio_e_fim_incluidos(self, c: Cenario) -> None:
        borda = registro(AGORA - timedelta(days=1))
        c.semear(borda)
        consulta = ConsultaHistorico(inicio=borda.ocorrido_em, fim=borda.ocorrido_em)
        assert c.consultar.executar(consulta).total == 1

    def test_nunca_mostra_registro_com_mais_de_14_dias(self, c: Cenario) -> None:
        """O worker pode estar atrasado: a consulta não depende dele (RN-38)."""
        no_limite = registro(AGORA - RETENCAO_AUDITORIA)
        velho = registro(AGORA - RETENCAO_AUDITORIA - timedelta(seconds=1))
        c.semear(no_limite, velho)
        for consulta in (ConsultaHistorico(), ConsultaHistorico(inicio=AGORA - timedelta(days=60))):
            assert [r.id for r in c.consultar.executar(consulta).itens] == [no_limite.id]

    def test_periodo_invertido(self, c: Cenario) -> None:
        with pytest.raises(ValorInvalido) as erro:
            c.consultar.executar(ConsultaHistorico(inicio=AGORA, fim=AGORA - timedelta(days=1)))
        assert erro.value.campo == "fim"

    @pytest.mark.parametrize("campo", ["inicio", "fim"])
    def test_data_sem_fuso_horario(self, c: Cenario, campo: str) -> None:
        """Sem fuso, "10/12 às 00:00" é ambíguo: em Brasília ou em UTC?"""
        sem_fuso = datetime(2026, 12, 10)
        with pytest.raises(ValorInvalido) as erro:
            c.consultar.executar(ConsultaHistorico(**{campo: sem_fuso}))  # type: ignore[arg-type]
        assert erro.value.campo == campo

    def test_banco_fora_vira_indisponivel(self, c: Cenario) -> None:
        c.banco.indisponivel = True
        with pytest.raises(ServicoIndisponivel):
            c.consultar.executar(ConsultaHistorico())


class TestExpurgo:
    def test_relogio_14_dias_a_frente_apaga_so_os_antigos(self, c: Cenario) -> None:
        antigo, recente = registro(AGORA), registro(AGORA + timedelta(days=3))
        c.semear(antigo, recente)
        c.relogio.avancar(RETENCAO_AUDITORIA + timedelta(days=1))
        assert c.expurgar.executar() == 1
        assert c.banco.auditoria == [recente]

    def test_exatamente_14_dias_ainda_vale(self, c: Cenario) -> None:
        c.semear(registro(AGORA))
        c.relogio.avancar(RETENCAO_AUDITORIA)
        assert c.expurgar.executar() == 0
        c.relogio.avancar(timedelta(microseconds=1))
        assert c.expurgar.executar() == 1

    def test_repetir_preserva_os_validos(self, c: Cenario) -> None:
        validos = [registro(AGORA - timedelta(days=d)) for d in range(14)]
        c.semear(*validos, registro(AGORA - timedelta(days=20)))
        assert c.expurgar.executar() == 1
        for _ in range(3):
            assert c.expurgar.executar() == 0
        assert c.banco.auditoria == validos

    def test_banco_fora_vira_indisponivel(self, c: Cenario) -> None:
        c.banco.indisponivel = True
        with pytest.raises(ServicoIndisponivel):
            c.expurgar.executar()


def test_historico_traz_produtos_e_categorias(c: Cenario) -> None:
    """RN-38: as mudanças reais dos dois casos de uso aparecem na consulta."""
    uow = lambda: UnitOfWorkEmMemoria(c.banco)  # noqa: E731
    categorias = GerirCategorias(uow, c.relogio)
    produtos = GerirProdutos(uow, ArmazenamentoImagemEmMemoria(), c.relogio)
    nova = categorias.criar_categoria(ADMIN, "Répteis")
    c.relogio.avancar(timedelta(minutes=1))
    entrada = EntradaProduto(
        nome="Terrário",
        descricao="Vidro.",
        preco="300.00",
        categoria_id=nova.id,
        subcategoria_id=None,
        selo=None,
        imagem=EntradaImagem(url="https://cdn.exemplo.com/t.jpg"),
        disponibilidade=Disponibilidade.A_VENDA,
    )
    criado = produtos.cadastrar(ADMIN, uuid4(), entrada)
    c.relogio.avancar(timedelta(minutes=1))
    produtos.editar(ADMIN, criado.id, replace(entrada, preco="280.00"))
    itens = c.consultar.executar(ConsultaHistorico()).itens
    assert [(r.tipo_item, r.acao, r.item_nome) for r in itens] == [
        (TipoItemAuditoria.PRODUTO, AcaoAuditoria.EDICAO, "Terrário"),
        (TipoItemAuditoria.PRODUTO, AcaoAuditoria.CRIACAO, "Terrário"),
        (TipoItemAuditoria.CATEGORIA, AcaoAuditoria.CRIACAO, "Répteis"),
    ]
    assert itens[0].antes is not None and itens[0].depois is not None
    assert (itens[0].antes["preco"], itens[0].depois["preco"]) == ("300.00", "280.00")


class TestWorker:
    def test_expurga_ao_subir_e_a_cada_intervalo(self, tmp_path: Path) -> None:
        chamadas: list[int] = []
        parar = threading.Event()
        esperas: list[float] = []

        def esperar(segundos: float) -> bool:
            esperas.append(segundos)
            return len(chamadas) >= 3

        worker = Worker(lambda: chamadas.append(1) or 0, tmp_path / "batimento", esperar, parar)
        worker.rodar()
        assert len(chamadas) == 3
        assert esperas[:2] == [worker.intervalo.total_seconds()] * 2
        assert (tmp_path / "batimento").read_text(encoding="utf-8").startswith("ok")

    def test_falha_nao_derruba_e_tenta_de_novo_mais_cedo(self, tmp_path: Path) -> None:
        resultados: list[str] = []
        esperas: list[float] = []

        def expurgar() -> int:
            resultados.append("x")
            if len(resultados) == 1:
                raise ServicoIndisponivel
            return 2

        batimento = tmp_path / "batimento"
        existia_apos_falha: list[bool] = []

        def esperar(segundos: float) -> bool:
            esperas.append(segundos)
            existia_apos_falha.append(batimento.exists())
            return len(resultados) >= 2

        worker = Worker(expurgar, batimento, esperar, threading.Event())
        worker.rodar()
        assert resultados == ["x", "x"]
        assert esperas == [worker.nova_tentativa.total_seconds(), worker.intervalo.total_seconds()]
        assert worker.nova_tentativa < worker.intervalo
        # A falha não conta como batimento: só o expurgo que deu certo renova o arquivo.
        assert existia_apos_falha == [False, True]
        assert batimento.read_text(encoding="utf-8").startswith("ok")

    def test_com_o_caso_de_uso_e_relogio_14_dias_a_frente(self, tmp_path: Path) -> None:
        c = Cenario()
        antigo, recente = registro(AGORA), registro(AGORA + timedelta(days=3))
        c.semear(antigo, recente)
        c.relogio.avancar(RETENCAO_AUDITORIA + timedelta(days=1))
        parar = threading.Event()
        Worker(c.expurgar.executar, tmp_path / "b", lambda _: True, parar).rodar()
        assert c.banco.auditoria == [recente]

    def test_para_quando_pedem(self, tmp_path: Path) -> None:
        parar = threading.Event()
        parar.set()
        chamadas: list[int] = []
        Worker(lambda: chamadas.append(1) or 0, tmp_path / "b", parar.wait, parar).rodar()
        assert chamadas == []


def test_compose_sobe_o_worker_com_healthcheck() -> None:
    compose = (Path(__file__).parents[3] / "docker-compose.yml").read_text(encoding="utf-8")
    bloco = compose.split("\n  worker:\n", 1)[1].split("\n\n", 1)[0]
    assert 'command: ["python", "-m", "dogmania.worker"]' in bloco
    assert "DOGMANIA_DATABASE_URL:" in bloco
    assert "DOGMANIA_URL_SITE:" in bloco  # exigido em produção pelas configurações
    assert BATIMENTO_PADRAO.as_posix() in bloco
    assert "condition: service_completed_successfully" in bloco
    assert "restart: unless-stopped" in bloco


def test_worker_sem_banco_nao_sobe(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("DOGMANIA_DATABASE_URL", raising=False)
    with pytest.raises(SystemExit, match="DOGMANIA_DATABASE_URL"):
        main()


def test_retencao_e_de_14_dias() -> None:
    assert timedelta(days=14) == RETENCAO_AUDITORIA
    assert datetime(2026, 1, 15, tzinfo=UTC) - RETENCAO_AUDITORIA == datetime(
        2026, 1, 1, tzinfo=UTC
    )
