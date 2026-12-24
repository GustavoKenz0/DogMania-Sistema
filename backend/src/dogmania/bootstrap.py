"""Composição: escolhe os adaptadores e injeta nas portas (único lugar que conhece os dois)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID

from sqlalchemy import Engine, NullPool, create_engine

from dogmania.adapters.outbound.email import (
    NotificadorEmailNaoConfigurado,
    NotificadorEmailNoLog,
    NotificadorEmailSmtp,
)
from dogmania.adapters.outbound.estado_monitor import EstadoLocalEmArquivo
from dogmania.adapters.outbound.imagens import (
    ArmazenamentoImagemEmDisco,
    ArmazenamentoImagemNaoConfigurado,
    ProcessadorImagemPillow,
)
from dogmania.adapters.outbound.imagens_blob import ArmazenamentoImagemVercelBlob
from dogmania.adapters.outbound.memoria import (
    ArmazenamentoImagemEmMemoria,
    BancoEmMemoria,
    EstadoLocalEmMemoria,
    LimitadorTentativasEmMemoria,
    SessaoAdminEmMemoria,
    SondaSiteFalsa,
    UnitOfWorkEmMemoria,
)
from dogmania.adapters.outbound.memoria.consultas import (
    CatalogoPublicoEmMemoria,
    ConsultaAuditoriaEmMemoria,
    ConsultaProdutosAdminEmMemoria,
)
from dogmania.adapters.outbound.relogio import RelogioDoSistema
from dogmania.adapters.outbound.senha_argon2 import HasherSenhaArgon2
from dogmania.adapters.outbound.sonda_site import SondaSiteHttp
from dogmania.adapters.outbound.sqlalchemy.catalogo import CatalogoPublicoSql
from dogmania.adapters.outbound.sqlalchemy.consultas_admin import ConsultaProdutosAdminSql
from dogmania.adapters.outbound.sqlalchemy.consultas_auditoria import ConsultaAuditoriaSql
from dogmania.adapters.outbound.sqlalchemy.limitador import LimitadorTentativasSql
from dogmania.adapters.outbound.sqlalchemy.monitoramento import MonitoramentoSql
from dogmania.adapters.outbound.sqlalchemy.sessoes import SessaoAdminSql
from dogmania.adapters.outbound.sqlalchemy.unidade_de_trabalho import FabricaUnitOfWorkSql
from dogmania.application.ports.inbound.acesso import (
    EntrarPort,
    GerirContasAdminPort,
    PedirRecuperacaoSenhaPort,
    RedefinirSenhaPort,
)
from dogmania.application.ports.inbound.auditoria import (
    ConsultarHistoricoPort,
    ExpurgarAuditoriaPort,
)
from dogmania.application.ports.inbound.catalogo import (
    BuscarCatalogoPort,
    ListarDestaquesPort,
    ListarRelacionadosPort,
    ObterProdutoPublicoPort,
)
from dogmania.application.ports.inbound.categorias import (
    GerirCategoriasPort,
    ListarCategoriasPort,
)
from dogmania.application.ports.inbound.fundacao import ObterDadosLojaPort, VerificarProntidaoPort
from dogmania.application.ports.inbound.monitoramento import (
    ConsultarAlertasPort,
    VerificarSistemaPort,
)
from dogmania.application.ports.inbound.produtos import (
    EnviarImagemPort,
    GerirProdutosPort,
    ListarProdutosAdminPort,
)
from dogmania.application.ports.outbound.acesso import LimitadorTentativasPort
from dogmania.application.ports.outbound.consultas import (
    CatalogoPublicoPort,
    ConsultaAuditoriaPort,
    ConsultaProdutosAdminPort,
)
from dogmania.application.ports.outbound.monitoramento import (
    EstadoLocalPort,
    MonitoramentoRepositoryPort,
    SondaSitePort,
)
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.ports.outbound.servicos import (
    ArmazenamentoImagemPort,
    NotificadorEmailPort,
    SessaoAdminPort,
)
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort
from dogmania.application.use_cases.acesso import (
    Entrar,
    GerirContasAdmin,
    PedirRecuperacaoSenha,
    RedefinirSenha,
)
from dogmania.application.use_cases.auditoria import ConsultarHistorico, ExpurgarAuditoria
from dogmania.application.use_cases.catalogo import (
    BuscarCatalogo,
    ListarDestaques,
    ListarRelacionados,
    ObterProdutoPublico,
)
from dogmania.application.use_cases.categorias import GerirCategorias, ListarCategorias
from dogmania.application.use_cases.fundacao import ObterDadosLoja, VerificarProntidao
from dogmania.application.use_cases.monitoramento import ConsultarAlertas, VerificarSistema
from dogmania.application.use_cases.produtos import (
    CHAVE_ENVIOS_LOJA,
    EnviarImagem,
    GerirProdutos,
    ListarProdutosAdmin,
)
from dogmania.config.configuracoes import Configuracoes
from dogmania.config.loja import DADOS_LOJA
from dogmania.domain.conta import AdminAutenticado, ContaAdmin, EmailConta, Papel

# Conta fictícia do token de desenvolvimento (só no modo em memória, ADR-003 2.5).
CONTA_DESENVOLVIMENTO = AdminAutenticado(
    conta_id=UUID("00000000-0000-4000-8000-00000000d0c5"), papel=Papel.SUPER_ADMIN
)


@dataclass
class Container:
    """Dependências da aplicação. Cada lote acrescenta aqui os seus casos de uso."""

    configuracoes: Configuracoes
    relogio: RelogioPort
    uow_factory: Callable[[], UnitOfWorkPort]
    sessoes: SessaoAdminPort
    obter_dados_loja: ObterDadosLojaPort
    verificar_prontidao: VerificarProntidaoPort
    entrar: EntrarPort
    pedir_recuperacao: PedirRecuperacaoSenhaPort
    redefinir_senha: RedefinirSenhaPort
    gerir_contas: GerirContasAdminPort
    # Lote 1B — catálogo público (F04, F05; destaques da F01)
    buscar_catalogo: BuscarCatalogoPort
    obter_produto_publico: ObterProdutoPublicoPort
    listar_relacionados: ListarRelacionadosPort
    listar_destaques: ListarDestaquesPort
    # Lote 1C — categorias e subcategorias (F03)
    listar_categorias: ListarCategoriasPort
    gerir_categorias: GerirCategoriasPort
    # Lote 2B — cadastro, edição e imagem de produto (F09, F10, F13); o Lote 2A acrescenta
    # a disponibilidade e a exclusão (F11, F12) em ``gerir_produtos``
    gerir_produtos: GerirProdutosPort
    enviar_imagem: EnviarImagemPort
    # Lote 2A — lista do painel (F08)
    listar_produtos_admin: ListarProdutosAdminPort
    # Lote 2C — histórico de alterações e expurgo de 14 dias (F14)
    consultar_historico: ConsultarHistoricoPort
    expurgar_auditoria: ExpurgarAuditoriaPort
    # Lote 3 — alertas operacionais (F15)
    consultar_alertas: ConsultarAlertasPort
    verificar_sistema: VerificarSistemaPort


def _notificador(config: Configuracoes) -> NotificadorEmailPort:
    if config.smtp_host:
        senha = config.smtp_senha.get_secret_value() if config.smtp_senha else None
        return NotificadorEmailSmtp(
            host=config.smtp_host,
            porta=config.smtp_porta,
            remetente=config.smtp_remetente,
            usuario=config.smtp_usuario,
            senha=senha,
        )
    return NotificadorEmailNaoConfigurado() if config.em_producao else NotificadorEmailNoLog()


def _sessoes_em_memoria(
    config: Configuracoes, banco: BancoEmMemoria, relogio: RelogioPort
) -> SessaoAdminPort:
    """Sem banco: sessões em memória. O token de desenvolvimento do Lote 0 continua valendo
    aqui (nunca em produção), com uma conta fictícia sem senha utilizável."""
    sessoes = SessaoAdminEmMemoria(banco)
    token = config.token_admin_desenvolvimento
    if token is not None and not config.em_producao:
        banco.contas[CONTA_DESENVOLVIMENTO.conta_id] = ContaAdmin(
            id=CONTA_DESENVOLVIMENTO.conta_id,
            email=EmailConta("desenvolvimento@dogmania.local"),
            senha_hash="!",
            papel=CONTA_DESENVOLVIMENTO.papel,
        )
        segredo = token.get_secret_value()
        sessoes.criar(
            CONTA_DESENVOLVIMENTO,
            agora=relogio.agora(),
            token=segredo,
            csrf=segredo,
            duracao=timedelta(days=3650),
        )
    return sessoes


def _imagens(config: Configuracoes) -> ArmazenamentoImagemPort | None:
    if config.diretorio_imagens:
        return ArmazenamentoImagemEmDisco(config.diretorio_imagens)
    return ArmazenamentoImagemVercelBlob(config.loja_blob) if config.loja_blob else None


def _estado_local(config: Configuracoes) -> EstadoLocalPort:
    pasta = config.diretorio_worker
    return EstadoLocalEmArquivo(pasta / "monitor.json") if pasta else EstadoLocalEmMemoria()


def _motor_monitor(url: str) -> Engine:
    """Conexão nova a cada consulta e com prazo: com o banco travado, uma conexão reaproveitada
    esperaria para sempre e o alerta de banco inacessível nunca sairia."""
    return create_engine(url, poolclass=NullPool, connect_args={"connect_timeout": 5})


def _montar(
    config: Configuracoes,
    uow_factory: Callable[[], UnitOfWorkPort],
    relogio: RelogioPort,
    sessoes: SessaoAdminPort,
    notificador: NotificadorEmailPort,
    catalogo: CatalogoPublicoPort,
    consulta_admin: ConsultaProdutosAdminPort,
    auditoria: ConsultaAuditoriaPort,
    imagens: ArmazenamentoImagemPort,
    limitador: LimitadorTentativasPort,
    monitoramento: MonitoramentoRepositoryPort,
    sonda_site: SondaSitePort,
) -> Container:
    hasher = HasherSenhaArgon2()
    return Container(
        configuracoes=config,
        relogio=relogio,
        uow_factory=uow_factory,
        sessoes=sessoes,
        obter_dados_loja=ObterDadosLoja(DADOS_LOJA),
        verificar_prontidao=VerificarProntidao(uow_factory),
        entrar=Entrar(uow_factory, sessoes, hasher, limitador, relogio),
        pedir_recuperacao=PedirRecuperacaoSenha(
            uow_factory, notificador, limitador, relogio, config.url_site
        ),
        redefinir_senha=RedefinirSenha(uow_factory, sessoes, hasher, relogio),
        gerir_contas=GerirContasAdmin(uow_factory, sessoes, hasher),
        buscar_catalogo=BuscarCatalogo(uow_factory, catalogo, imagens.url_publica),
        obter_produto_publico=ObterProdutoPublico(uow_factory, catalogo, imagens.url_publica),
        listar_relacionados=ListarRelacionados(uow_factory, catalogo, imagens.url_publica),
        listar_destaques=ListarDestaques(uow_factory, catalogo, imagens.url_publica),
        listar_categorias=ListarCategorias(uow_factory),
        gerir_categorias=GerirCategorias(uow_factory, relogio),
        gerir_produtos=GerirProdutos(uow_factory, imagens, relogio),
        enviar_imagem=EnviarImagem(ProcessadorImagemPillow(), imagens, limitador, relogio),
        listar_produtos_admin=ListarProdutosAdmin(uow_factory, consulta_admin, imagens.url_publica),
        consultar_historico=ConsultarHistorico(auditoria, relogio),
        expurgar_auditoria=ExpurgarAuditoria(auditoria, relogio),
        consultar_alertas=ConsultarAlertas(
            monitoramento, relogio, email_configurado=config.destino_alertas is not None
        ),
        verificar_sistema=VerificarSistema(
            monitoramento,
            sonda_site,
            notificador,
            relogio,
            config.destino_alertas,
            _estado_local(config),
        ),
    )


def montar_container_em_memoria(
    config: Configuracoes,
    banco: BancoEmMemoria | None = None,
    relogio: RelogioPort | None = None,
    notificador: NotificadorEmailPort | None = None,
) -> Container:
    banco_usado = banco or BancoEmMemoria.com_taxonomia_inicial()
    relogio_usado = relogio or RelogioDoSistema()
    return _montar(
        config,
        lambda: UnitOfWorkEmMemoria(banco_usado),
        relogio_usado,
        _sessoes_em_memoria(config, banco_usado, relogio_usado),
        notificador or _notificador(config),
        CatalogoPublicoEmMemoria(banco_usado),
        ConsultaProdutosAdminEmMemoria(banco_usado),
        ConsultaAuditoriaEmMemoria(banco_usado),
        _imagens(config) or ArmazenamentoImagemEmMemoria(),
        LimitadorTentativasEmMemoria(),
        banco_usado.monitoramento,
        SondaSiteFalsa(),
    )


def montar_container(config: Configuracoes) -> Container:
    if config.database_url is None:
        return montar_container_em_memoria(config)
    url = config.database_url.get_secret_value()
    motor = create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=5)
    return _montar(
        config,
        FabricaUnitOfWorkSql(motor),
        RelogioDoSistema(),
        SessaoAdminSql(motor),
        _notificador(config),
        CatalogoPublicoSql(motor),
        ConsultaProdutosAdminSql(motor),
        ConsultaAuditoriaSql(motor),
        _imagens(config) or ArmazenamentoImagemNaoConfigurado(),
        LimitadorTentativasSql(motor, chaves_longas=[CHAVE_ENVIOS_LOJA]),
        MonitoramentoSql(_motor_monitor(url)),
        SondaSiteHttp(config.url_monitorada or config.url_site),
    )
