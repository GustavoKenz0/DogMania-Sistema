from dogmania.adapters.outbound.memoria import BancoEmMemoria, UnitOfWorkEmMemoria
from dogmania.application.ports.inbound.fundacao import EstadoProntidao
from dogmania.application.use_cases.fundacao import ObterDadosLoja, VerificarProntidao
from dogmania.config.loja import DADOS_LOJA


def test_obter_dados_loja() -> None:
    assert ObterDadosLoja(DADOS_LOJA).executar() is DADOS_LOJA


def test_prontidao() -> None:
    banco = BancoEmMemoria.com_taxonomia_inicial()
    caso = VerificarProntidao(lambda: UnitOfWorkEmMemoria(banco))
    assert caso.executar() is EstadoProntidao.PRONTO
    banco.indisponivel = True
    assert caso.executar() is EstadoProntidao.INDISPONIVEL
    banco.indisponivel = False
    banco.categorias.clear()
    assert caso.executar() is EstadoProntidao.INDISPONIVEL
