"""Adaptadores em memória de todas as portas de saída (para testes e desenvolvimento)."""

from dogmania.adapters.outbound.memoria.banco import BancoEmMemoria, RecuperacaoEmMemoria
from dogmania.adapters.outbound.memoria.consultas import (
    CatalogoPublicoEmMemoria,
    ConsultaAuditoriaEmMemoria,
    ConsultaProdutosAdminEmMemoria,
)
from dogmania.adapters.outbound.memoria.monitoramento import (
    EstadoLocalEmMemoria,
    MonitoramentoEmMemoria,
    SondaSiteFalsa,
)
from dogmania.adapters.outbound.memoria.repositorios import (
    AuditoriaEmMemoria,
    CategoriaRepositoryEmMemoria,
    ContaAdminRepositoryEmMemoria,
    ProdutoRepositoryEmMemoria,
    RecuperacaoSenhaEmMemoria,
)
from dogmania.adapters.outbound.memoria.servicos import (
    ArmazenamentoImagemEmMemoria,
    HasherSenhaFalso,
    LimitadorTentativasEmMemoria,
    NotificadorEmailEmMemoria,
    RelogioFixo,
    SessaoAdminEmMemoria,
)
from dogmania.adapters.outbound.memoria.unidade_de_trabalho import UnitOfWorkEmMemoria

__all__ = [
    "ArmazenamentoImagemEmMemoria",
    "AuditoriaEmMemoria",
    "BancoEmMemoria",
    "CatalogoPublicoEmMemoria",
    "CategoriaRepositoryEmMemoria",
    "ConsultaAuditoriaEmMemoria",
    "ConsultaProdutosAdminEmMemoria",
    "ContaAdminRepositoryEmMemoria",
    "EstadoLocalEmMemoria",
    "HasherSenhaFalso",
    "LimitadorTentativasEmMemoria",
    "MonitoramentoEmMemoria",
    "NotificadorEmailEmMemoria",
    "ProdutoRepositoryEmMemoria",
    "RecuperacaoEmMemoria",
    "RecuperacaoSenhaEmMemoria",
    "RelogioFixo",
    "SessaoAdminEmMemoria",
    "SondaSiteFalsa",
    "UnitOfWorkEmMemoria",
]
