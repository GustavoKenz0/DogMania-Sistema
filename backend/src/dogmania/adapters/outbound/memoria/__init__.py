"""Adaptadores em memória de todas as portas de saída (para testes e desenvolvimento)."""

from dogmania.adapters.outbound.memoria.banco import BancoEmMemoria
from dogmania.adapters.outbound.memoria.consultas import (
    CatalogoPublicoEmMemoria,
    ConsultaAuditoriaEmMemoria,
    ConsultaProdutosAdminEmMemoria,
)
from dogmania.adapters.outbound.memoria.repositorios import (
    AuditoriaEmMemoria,
    CategoriaRepositoryEmMemoria,
    ProdutoRepositoryEmMemoria,
)
from dogmania.adapters.outbound.memoria.servicos import (
    ArmazenamentoImagemEmMemoria,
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
    "NotificadorEmailEmMemoria",
    "ProdutoRepositoryEmMemoria",
    "RelogioFixo",
    "SessaoAdminEmMemoria",
    "UnitOfWorkEmMemoria",
]
