"""Gera o contrato congelado: ``python -m dogmania.adapters.inbound.http.exportar_openapi``."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from dogmania.adapters.inbound.http.app import criar_app
from dogmania.bootstrap import montar_container_em_memoria
from dogmania.config.configuracoes import Configuracoes

ARQUIVO_CONTRATO = Path(__file__).resolve().parents[6] / "docs" / "api" / "openapi-v0.json"


def gerar_contrato() -> dict[str, Any]:
    app = criar_app(montar_container_em_memoria(Configuracoes(ambiente="teste")))
    return app.openapi()


def main() -> None:
    ARQUIVO_CONTRATO.parent.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(gerar_contrato(), ensure_ascii=False, indent=2, sort_keys=True)
    ARQUIVO_CONTRATO.write_text(texto + "\n", encoding="utf-8")
    print(f"contrato gravado em {ARQUIVO_CONTRATO}")


if __name__ == "__main__":
    main()
