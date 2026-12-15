"""Ponto de entrada do servidor: ``uvicorn dogmania.main:app``."""

import logging

from dogmania.adapters.inbound.http.app import criar_app
from dogmania.bootstrap import montar_container
from dogmania.config.configuracoes import Configuracoes

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")

app = criar_app(montar_container(Configuracoes()))
