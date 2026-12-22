"""Migrações do banco de DOGMANIA_DATABASE_URL.

python -m dogmania.migrar                    aplica todas (serviço "migrar" do Compose)
python -m dogmania.migrar desfazer REVISAO   volta até REVISAO (retorno de versão,
                                             docs/operacao/publicacao.md)
"""

from __future__ import annotations

import sys
from collections.abc import Sequence

from dogmania.adapters.outbound.sqlalchemy.migracoes import aplicar_migracoes, desfazer_migracoes
from dogmania.config.configuracoes import Configuracoes

USO = "uso: python -m dogmania.migrar [desfazer REVISAO]"


def main(argumentos: Sequence[str] | None = None) -> None:
    args = list(sys.argv[1:] if argumentos is None else argumentos)
    url = Configuracoes().database_url
    if url is None:
        raise SystemExit("defina DOGMANIA_DATABASE_URL")
    if not args:
        aplicar_migracoes(url.get_secret_value())
    elif len(args) == 2 and args[0] == "desfazer" and args[1]:
        desfazer_migracoes(url.get_secret_value(), args[1])
    else:
        raise SystemExit(USO)


if __name__ == "__main__":
    main()
