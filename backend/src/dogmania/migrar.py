"""``python -m dogmania.migrar``: aplica as migrações no banco de DOGMANIA_DATABASE_URL."""

from dogmania.adapters.outbound.sqlalchemy.migracoes import aplicar_migracoes
from dogmania.config.configuracoes import Configuracoes


def main() -> None:
    url = Configuracoes().database_url
    if url is None:
        raise SystemExit("defina DOGMANIA_DATABASE_URL")
    aplicar_migracoes(url.get_secret_value())


if __name__ == "__main__":
    main()
