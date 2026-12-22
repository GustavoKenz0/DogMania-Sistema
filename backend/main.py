"""Entrada da API na Vercel (ADR-012): lá o código em ``src/`` não está no caminho de importação.

No Docker e no desenvolvimento, a entrada continua sendo ``dogmania.main:app``."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / "src"))

from dogmania.main import app

__all__ = ["app"]
