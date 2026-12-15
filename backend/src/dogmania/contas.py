"""Contas administrativas pela linha de comando (não há cadastro público — RF-ADM-01).

    python -m dogmania.contas criar EMAIL --papel ADMIN|SUPER_ADMIN
    python -m dogmania.contas senha EMAIL
    python -m dogmania.contas desativar EMAIL
    python -m dogmania.contas ativar EMAIL

A senha é pedida sem eco, duas vezes; nunca por argumento (ficaria no histórico do shell).
"""

from __future__ import annotations

import argparse
import getpass
import sys
from collections.abc import Callable, Sequence

from dogmania.application.ports.inbound.acesso import GerirContasAdminPort
from dogmania.domain.conta import Papel
from dogmania.domain.erros import RegraVioladaError, ValorInvalido

LerSenha = Callable[[str], str]


def _ler_senha_confirmada(ler: LerSenha) -> str:
    senha = ler("Nova senha (12 a 128 caracteres): ")
    if ler("Repita a senha: ") != senha:
        raise ValorInvalido("nova_senha", "As senhas digitadas não são iguais.")
    return senha


def _argumentos() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m dogmania.contas", description=__doc__)
    sub = parser.add_subparsers(dest="comando", required=True)
    criar = sub.add_parser("criar", help="cria uma conta ativa")
    criar.add_argument("email")
    criar.add_argument("--papel", choices=[p.value for p in Papel], required=True)
    for nome, ajuda in (
        ("senha", "troca a senha e encerra as sessões"),
        ("desativar", "bloqueia o acesso e encerra as sessões"),
        ("ativar", "libera o acesso de novo"),
    ):
        sub.add_parser(nome, help=ajuda).add_argument("email")
    return parser


def executar(
    argv: Sequence[str], contas: GerirContasAdminPort, ler_senha: LerSenha = getpass.getpass
) -> int:
    args = _argumentos().parse_args(argv)
    try:
        if args.comando == "criar":
            senha = _ler_senha_confirmada(ler_senha)
            conta = contas.criar(args.email, Papel(args.papel), senha)
            print(f"Conta {conta.papel.value} criada para {conta.email.valor}.")
        elif args.comando == "senha":
            contas.trocar_senha(args.email, _ler_senha_confirmada(ler_senha))
            print("Senha trocada; as sessões abertas foram encerradas.")
        else:
            ativa = args.comando == "ativar"
            contas.definir_ativa(args.email, ativa=ativa)
            print("Conta ativada." if ativa else "Conta desativada; sessões encerradas.")
    except ValorInvalido as erro:
        print(f"Erro: {erro.mensagem}", file=sys.stderr)
        return 2
    except RegraVioladaError as erro:
        print(f"Erro: {erro.mensagem}", file=sys.stderr)
        return 1
    return 0


def main() -> None:
    from dogmania.bootstrap import montar_container
    from dogmania.config.configuracoes import Configuracoes

    configuracoes = Configuracoes()
    if configuracoes.database_url is None:
        raise SystemExit("defina DOGMANIA_DATABASE_URL (contas só existem no banco)")
    raise SystemExit(executar(sys.argv[1:], montar_container(configuracoes).gerir_contas))


if __name__ == "__main__":
    main()
