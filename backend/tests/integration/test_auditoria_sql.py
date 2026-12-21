"""F14 no PostgreSQL: consulta, expurgo em lotes e registros imutáveis (Lote 2C · ADR-009)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError

from dogmania.adapters.outbound.memoria import ArmazenamentoImagemEmMemoria, RelogioFixo
from dogmania.adapters.outbound.sqlalchemy.consultas_auditoria import ConsultaAuditoriaSql
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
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
from dogmania.domain.valores import Disponibilidade
from tests.fabricas import ADMIN


def agora() -> datetime:
    """O banco confere a idade pelo próprio relógio (trigger da 0004): cada teste lê o seu."""
    return datetime.now(UTC)


def registro(
    quando: datetime,
    acao: AcaoAuditoria = AcaoAuditoria.EDICAO,
    tipo: TipoItemAuditoria = TipoItemAuditoria.PRODUTO,
) -> RegistroAuditoria:
    return RegistroAuditoria.de(
        ADMIN,
        acao,
        tipo,
        uuid4(),
        "Ração",
        quando,
        antes={"preco": "1.00"},
        depois={"preco": "2.00"},
    )


def gravar(motor: Engine, *registros: RegistroAuditoria) -> None:
    uow = FabricaUnitOfWorkSql(motor)
    with uow() as u:
        for r in registros:
            u.auditoria.registrar(r)
        u.commit()


def contar(motor: Engine) -> int:
    with motor.connect() as c:
        return int(c.execute(text("select count(*) from registros_auditoria")).scalar_one())


def test_consulta_filtra_e_pagina(banco_limpo: Engine) -> None:
    hoje = agora()
    alvo = registro(hoje - timedelta(days=2), AcaoAuditoria.EXCLUSAO, TipoItemAuditoria.CATEGORIA)
    recentes = [registro(hoje - timedelta(hours=h)) for h in (1, 2, 3)]
    gravar(banco_limpo, alvo, *recentes, registro(hoje - timedelta(days=20)))
    consultar = ConsultarHistorico(ConsultaAuditoriaSql(banco_limpo), RelogioFixo(hoje))
    tudo = consultar.executar(ConsultaHistorico())
    assert tudo.total == 4  # o de 20 dias não aparece, mesmo sem expurgo
    assert tudo.itens == [*recentes, alvo]
    filtrado = consultar.executar(
        ConsultaHistorico(
            inicio=hoje - timedelta(days=3),
            fim=hoje - timedelta(days=1, hours=12),
            acao=AcaoAuditoria.EXCLUSAO,
            tipo_item=TipoItemAuditoria.CATEGORIA,
            item_id=alvo.item_id,
        )
    )
    assert filtrado.itens == [alvo]
    pagina = consultar.executar(ConsultaHistorico(pagina=2, tamanho=3))
    assert (pagina.total, pagina.total_paginas, pagina.itens) == (4, 2, [alvo])
    alem = consultar.executar(ConsultaHistorico(pagina=9, tamanho=3))
    assert (alem.total, alem.itens) == (4, [])


def test_mesmo_instante_pagina_sem_repetir_nem_pular(banco_limpo: Engine) -> None:
    hoje = agora()
    mesmos = [registro(hoje - timedelta(hours=1)) for _ in range(10)]
    gravar(banco_limpo, *mesmos)
    consultar = ConsultarHistorico(ConsultaAuditoriaSql(banco_limpo), RelogioFixo(hoje))
    vistos = [
        r.id
        for p in range(1, 5)
        for r in consultar.executar(ConsultaHistorico(pagina=p, tamanho=3)).itens
    ]
    assert vistos == sorted((r.id for r in mesmos), key=str, reverse=True)


def test_bordas_do_periodo_e_dos_14_dias(banco_limpo: Engine) -> None:
    hoje = agora()
    no_limite = registro(hoje - RETENCAO_AUDITORIA)
    passou = registro(hoje - RETENCAO_AUDITORIA - timedelta(microseconds=1))
    gravar(banco_limpo, no_limite, passou)
    consulta = ConsultaAuditoriaSql(banco_limpo)
    consultar = ConsultarHistorico(consulta, RelogioFixo(hoje))
    assert consultar.executar(ConsultaHistorico()).itens == [no_limite]
    exato = ConsultaHistorico(inicio=no_limite.ocorrido_em, fim=no_limite.ocorrido_em)
    assert consultar.executar(exato).itens == [no_limite]
    assert ExpurgarAuditoria(consulta, RelogioFixo(hoje)).executar() == 1
    assert consultar.executar(ConsultaHistorico()).itens == [no_limite]
    assert contar(banco_limpo) == 1


@pytest.mark.parametrize("vencidos", [6, 7], ids=["multiplo-do-lote", "sobra"])
def test_expurgo_em_lotes_e_repetido_preserva_os_validos(
    banco_limpo: Engine, vencidos: int
) -> None:
    hoje = agora()
    validos = [registro(hoje - timedelta(days=d)) for d in (0, 1, 13.9)]
    gravar(
        banco_limpo, *validos, *(registro(hoje - timedelta(days=15 + d)) for d in range(vencidos))
    )
    consulta = ConsultaAuditoriaSql(banco_limpo, lote=3)
    expurgar = ExpurgarAuditoria(consulta, RelogioFixo(hoje))
    assert expurgar.executar() == vencidos
    assert expurgar.executar() == 0
    assert contar(banco_limpo) == 3
    restantes = ConsultarHistorico(consulta, RelogioFixo(hoje)).executar(ConsultaHistorico())
    assert {r.id for r in restantes.itens} == {r.id for r in validos}


def test_historico_real_de_produto_e_categoria(banco_limpo: Engine) -> None:
    uow = FabricaUnitOfWorkSql(banco_limpo)
    relogio = RelogioFixo(agora())
    nova = GerirCategorias(uow, relogio).criar_categoria(ADMIN, "Répteis")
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
    relogio.avancar(timedelta(seconds=1))
    GerirProdutos(uow, ArmazenamentoImagemEmMemoria(), relogio).cadastrar(ADMIN, uuid4(), entrada)
    itens = ConsultarHistorico(ConsultaAuditoriaSql(banco_limpo), relogio).executar(
        ConsultaHistorico()
    )
    assert [(r.tipo_item, r.item_nome) for r in itens.itens] == [
        (TipoItemAuditoria.PRODUTO, "Terrário"),
        (TipoItemAuditoria.CATEGORIA, "Répteis"),
    ]
    assert itens.itens[0].depois is not None and itens.itens[0].depois["preco"] == "300.00"


@pytest.mark.parametrize(
    "comando",
    [
        "update registros_auditoria set item_nome = 'x'",
        "delete from registros_auditoria",
        "truncate registros_auditoria",
    ],
    ids=["update", "delete-recente", "truncate"],
)
def test_banco_recusa_alterar_ou_apagar_registro_valido(banco_limpo: Engine, comando: str) -> None:
    """RN-38: nem um erro de programa apaga o histórico dos últimos 14 dias (migração 0004)."""
    gravar(banco_limpo, registro(agora() - timedelta(days=1)))
    with pytest.raises(DBAPIError, match="RN-38"), banco_limpo.begin() as c:
        c.execute(text(comando))
    assert contar(banco_limpo) == 1


def test_relogio_da_aplicacao_adiantado_nao_trava_nem_apaga_o_recente(banco_limpo: Engine) -> None:
    """Com o relógio da aplicação 15 dias adiantado, o expurgo segue o do banco: apaga só o
    vencido, sem esbarrar no trigger (que faria o lote inteiro falhar para sempre)."""
    hoje = agora()
    recente, vencido = registro(hoje - timedelta(days=1)), registro(hoje - timedelta(days=20))
    gravar(banco_limpo, recente, vencido)
    adiantado = RelogioFixo(hoje + timedelta(days=15))
    assert ExpurgarAuditoria(ConsultaAuditoriaSql(banco_limpo), adiantado).executar() == 1
    assert contar(banco_limpo) == 1
