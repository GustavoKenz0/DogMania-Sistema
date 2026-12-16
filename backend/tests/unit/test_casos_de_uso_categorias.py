"""F03 — casos de uso de categorias e subcategorias (Lote 1C · RN-09 a RN-12, RN-38, RN-45)."""

from __future__ import annotations

from dataclasses import dataclass
from uuid import UUID, uuid4

import pytest

from dogmania.adapters.outbound.memoria import BancoEmMemoria, RelogioFixo, UnitOfWorkEmMemoria
from dogmania.adapters.outbound.memoria.repositorios import CategoriaRepositoryEmMemoria
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.use_cases.categorias import GerirCategorias, ListarCategorias
from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from dogmania.domain.categoria import LIGACOES_MAX, Categoria, ligar
from dogmania.domain.conta import AdminAutenticado, Papel
from dogmania.domain.erros import ItemNaoEncontrado, RegraVioladaError, ValorInvalido
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import NomeSubcategoria
from tests.fabricas import ADMIN, AGORA, produto

DONO = AdminAutenticado(
    conta_id=UUID("00000000-0000-4000-8000-000000000002"), papel=Papel.SUPER_ADMIN
)
CAES = id_categoria_inicial("Cães")
RACOES = id_categoria_inicial("Rações")
GATOS_ID = id_categoria_inicial("Gatos")
HIGIENE = id_categoria_inicial("Higiene")
RACAO_CAES = id_subcategoria_inicial("Cães", "Ração")
RACAO_GATOS = id_subcategoria_inicial("Gatos", "Ração")
PARA_CAES = id_subcategoria_inicial("Rações", "Ração para cães")
SHAMPOOS = id_subcategoria_inicial("Higiene", "Shampoos e Condicionadores")
BELEZA_CAES = id_subcategoria_inicial("Cães", "Beleza e Limpeza")
BELEZA_GATOS = id_subcategoria_inicial("Gatos", "Beleza e Limpeza")


@dataclass
class Cenario:
    banco: BancoEmMemoria
    gerir: GerirCategorias
    listar: ListarCategorias

    def ligadas(self, subcategoria_id: UUID) -> set[UUID]:
        for categoria in self.listar.executar():
            for sub in categoria.subcategorias:
                if sub.id == subcategoria_id:
                    return set(sub.ligadas_ids)
        raise AssertionError("subcategoria não existe")

    def auditoria(self) -> list[RegistroAuditoria]:
        return list(self.banco.auditoria)

    def com_produto(self, categoria_id: UUID, subcategoria_id: UUID | None = None) -> UUID:
        categoria = self.banco.categorias[categoria_id]
        item = produto(
            categoria, nome=f"Produto {uuid4().hex[:6]}", subcategoria_id=subcategoria_id
        )
        self.banco.semear_produtos(item)
        return item.id


@pytest.fixture
def c() -> Cenario:
    banco = BancoEmMemoria.com_taxonomia_inicial()
    relogio = RelogioFixo(AGORA)

    def fabrica() -> UnitOfWorkEmMemoria:
        return UnitOfWorkEmMemoria(banco)

    return Cenario(banco, GerirCategorias(fabrica, relogio), ListarCategorias(fabrica))


class TestListar:
    def test_publica_na_ordem_com_ligacoes_simetricas(self, c: Cenario) -> None:
        categorias = c.listar.executar()
        assert [x.nome for x in categorias][:3] == ["Cães", "Gatos", "Pássaros"]
        assert len(categorias) == 8
        assert c.ligadas(RACAO_CAES) == {PARA_CAES}
        assert c.ligadas(PARA_CAES) == {RACAO_CAES}
        assert c.ligadas(SHAMPOOS) == set()

    def test_ligadas_seguem_a_ordem_do_menu(self, c: Cenario) -> None:
        c.gerir.editar_subcategoria(
            ADMIN, HIGIENE, SHAMPOOS, "Shampoos e Condicionadores", [BELEZA_GATOS, BELEZA_CAES]
        )
        higiene = next(x for x in c.listar.executar() if x.id == HIGIENE)
        shampoos = next(s for s in higiene.subcategorias if s.id == SHAMPOOS)
        assert shampoos.ligadas_ids == (BELEZA_CAES, BELEZA_GATOS)

    def test_admin_conta_produtos(self, c: Cenario) -> None:
        c.com_produto(CAES, RACAO_CAES)
        c.com_produto(CAES)
        caes = next(x for x in c.gerir.listar() if x.id == CAES)
        assert caes.quantidade_produtos == 2
        racao = next(s for s in caes.subcategorias if s.id == RACAO_CAES)
        assert racao.quantidade_produtos == 1

    def test_banco_fora_vira_indisponivel(self, c: Cenario) -> None:
        c.banco.indisponivel = True
        with pytest.raises(ServicoIndisponivel):
            c.listar.executar()
        with pytest.raises(ServicoIndisponivel):
            c.gerir.listar()


class TestCategoria:
    def test_criar_no_fim_com_auditoria(self, c: Cenario) -> None:
        criada = c.gerir.criar_categoria(ADMIN, "  Répteis  ")
        assert criada.nome == "Répteis"
        assert criada.ordem == 9
        assert criada.subcategorias == ()
        (registro,) = c.auditoria()
        assert registro.acao is AcaoAuditoria.CRIACAO
        assert registro.tipo_item is TipoItemAuditoria.CATEGORIA
        assert registro.conta_id == ADMIN.conta_id
        assert registro.item_id == criada.id
        assert registro.antes is None
        assert registro.depois == {"nome": "Répteis"}
        assert registro.ocorrido_em == AGORA

    @pytest.mark.parametrize("nome", ["cães", " CÃES ", "Cães"])
    def test_nome_repetido_sem_caixa(self, c: Cenario, nome: str) -> None:
        with pytest.raises(RegraVioladaError) as erro:
            c.gerir.criar_categoria(ADMIN, nome)
        assert erro.value.codigo == "categoria_duplicada"
        assert c.auditoria() == []

    @pytest.mark.parametrize("nome", ["Todos", "TODOS", "", "   ", "X", "a" * 81])
    def test_nome_invalido(self, c: Cenario, nome: str) -> None:
        with pytest.raises(ValorInvalido) as erro:
            c.gerir.criar_categoria(ADMIN, nome)
        assert erro.value.campo == "nome"
        assert len(c.banco.categorias) == 8

    def test_renomear_mantem_produtos_e_audita(self, c: Cenario) -> None:
        produto_id = c.com_produto(CAES, RACAO_CAES)
        renomeada = c.gerir.renomear_categoria(ADMIN, CAES, "Cachorros")
        assert renomeada.nome == "Cachorros"
        assert renomeada.quantidade_produtos == 1
        assert c.banco.produtos[produto_id].categoria_id == CAES
        (registro,) = c.auditoria()
        assert registro.acao is AcaoAuditoria.EDICAO
        assert registro.antes == {"nome": "Cães"}
        assert registro.depois == {"nome": "Cachorros"}

    def test_renomear_so_a_caixa_da_propria(self, c: Cenario) -> None:
        assert c.gerir.renomear_categoria(ADMIN, CAES, "CÃES").nome == "CÃES"

    def test_renomear_para_nome_de_outra(self, c: Cenario) -> None:
        with pytest.raises(RegraVioladaError):
            c.gerir.renomear_categoria(ADMIN, CAES, "gatos")
        assert c.auditoria() == []

    def test_renomear_inexistente(self, c: Cenario) -> None:
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.renomear_categoria(ADMIN, uuid4(), "Nova")

    def test_edicao_simultanea_vale_a_ultima_e_audita_as_duas(self, c: Cenario) -> None:
        """RN-45: duas contas, duas gravações, dois registros com antes e depois."""
        c.gerir.renomear_categoria(ADMIN, CAES, "Cachorros")
        c.gerir.renomear_categoria(DONO, CAES, "Cães e Filhotes")
        assert c.banco.categorias[CAES].nome.valor == "Cães e Filhotes"
        primeiro, segundo = c.auditoria()
        assert (primeiro.conta_id, primeiro.depois) == (ADMIN.conta_id, {"nome": "Cachorros"})
        assert (segundo.conta_id, segundo.antes) == (DONO.conta_id, {"nome": "Cachorros"})
        assert segundo.conta_papel is Papel.SUPER_ADMIN

    def test_excluir_com_produtos_informa_quantos(self, c: Cenario) -> None:
        c.com_produto(CAES, RACAO_CAES)
        c.com_produto(CAES)
        with pytest.raises(RegraVioladaError) as erro:
            c.gerir.excluir_categoria(ADMIN, CAES)
        assert erro.value.codigo == "categoria_com_produtos"
        assert "2 produtos" in erro.value.mensagem
        assert CAES in c.banco.categorias
        assert c.auditoria() == []

    def test_excluir_com_um_produto_no_singular(self, c: Cenario) -> None:
        c.com_produto(CAES)
        with pytest.raises(RegraVioladaError) as erro:
            c.gerir.excluir_categoria(ADMIN, CAES)
        assert "1 produto vinculado" in erro.value.mensagem

    def test_excluir_sem_produtos_desfaz_ligacoes_e_audita(self, c: Cenario) -> None:
        c.gerir.excluir_categoria(ADMIN, RACOES)
        assert RACOES not in c.banco.categorias
        assert c.ligadas(RACAO_CAES) == set()
        registros = c.auditoria()
        assert registros[0].tipo_item is TipoItemAuditoria.CATEGORIA
        assert registros[0].acao is AcaoAuditoria.EXCLUSAO
        assert registros[0].antes is not None and registros[0].antes["nome"] == "Rações"
        assert registros[0].depois is None
        subs = [r for r in registros if r.acao is AcaoAuditoria.EXCLUSAO][1:]
        assert len(subs) == 9
        ligacoes = [r for r in registros if r.acao is AcaoAuditoria.EDICAO]
        assert len(ligacoes) == 9
        assert all(r.depois == {"ligada_a": None} for r in ligacoes)

    def test_excluir_inexistente(self, c: Cenario) -> None:
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.excluir_categoria(ADMIN, uuid4())


class TestSubcategoria:
    def test_criar_com_varias_ligacoes(self, c: Cenario) -> None:
        criada = c.gerir.criar_subcategoria(
            ADMIN, HIGIENE, "Perfumes", [BELEZA_CAES, BELEZA_GATOS, BELEZA_CAES]
        )
        assert criada.nome == "Perfumes"
        assert set(criada.ligadas_ids) == {BELEZA_CAES, BELEZA_GATOS}
        assert c.ligadas(BELEZA_CAES) == {criada.id}
        registros = c.auditoria()
        assert registros[0].acao is AcaoAuditoria.CRIACAO
        assert registros[0].tipo_item is TipoItemAuditoria.SUBCATEGORIA
        assert registros[0].depois == {"nome": "Perfumes", "categoria": "Higiene"}
        ligacoes = registros[1:]
        assert len(ligacoes) == 2
        assert all(r.acao is AcaoAuditoria.EDICAO and r.item_id == criada.id for r in ligacoes)
        assert all(r.antes == {"ligada_a": None} for r in ligacoes)
        assert {r.depois["ligada_a"]["nome"] for r in ligacoes if r.depois} == {
            "Cães › Beleza e Limpeza",
            "Gatos › Beleza e Limpeza",
        }

    def test_criar_ligada_na_mesma_categoria(self, c: Cenario) -> None:
        criada = c.gerir.criar_subcategoria(ADMIN, CAES, "Ração Úmida", [RACAO_CAES])
        assert c.ligadas(RACAO_CAES) == {PARA_CAES, criada.id}

    def test_nome_repetido_na_categoria(self, c: Cenario) -> None:
        with pytest.raises(RegraVioladaError) as erro:
            c.gerir.criar_subcategoria(ADMIN, CAES, "ração", [])
        assert erro.value.codigo == "subcategoria_duplicada"

    def test_mesmo_nome_em_outra_categoria_pode(self, c: Cenario) -> None:
        assert c.gerir.criar_subcategoria(ADMIN, RACOES, "Ração", []).nome == "Ração"

    def test_ligada_inexistente(self, c: Cenario) -> None:
        with pytest.raises(ValorInvalido) as erro:
            c.gerir.criar_subcategoria(ADMIN, CAES, "Nova", [uuid4()])
        assert erro.value.campo == "ligadas_ids"
        assert c.auditoria() == []

    def test_ligacoes_acima_do_limite(self, c: Cenario) -> None:
        todas = [s.id for x in c.banco.categorias.values() for s in x.subcategorias]
        with pytest.raises(ValorInvalido) as erro:
            c.gerir.criar_subcategoria(ADMIN, CAES, "Nova", todas[: LIGACOES_MAX + 1])
        assert erro.value.campo == "ligadas_ids"

    def test_categoria_inexistente(self, c: Cenario) -> None:
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.criar_subcategoria(ADMIN, uuid4(), "Nova", [])

    def test_editar_substitui_o_conjunto(self, c: Cenario) -> None:
        editada = c.gerir.editar_subcategoria(
            ADMIN, RACOES, PARA_CAES, "Rações para cães", [RACAO_GATOS]
        )
        assert editada.nome == "Rações para cães"
        assert editada.ligadas_ids == (RACAO_GATOS,)
        assert c.ligadas(RACAO_CAES) == set()
        assert PARA_CAES in c.ligadas(RACAO_GATOS)
        nome, desfeita, criada = c.auditoria()
        assert nome.antes == {"nome": "Ração para cães"}
        assert nome.depois == {"nome": "Rações para cães"}
        assert desfeita.antes == {"ligada_a": {"id": str(RACAO_CAES), "nome": "Cães › Ração"}}
        assert desfeita.depois == {"ligada_a": None}
        assert criada.antes == {"ligada_a": None}
        assert criada.depois == {"ligada_a": {"id": str(RACAO_GATOS), "nome": "Gatos › Ração"}}

    def test_editar_ligacao_vinda_do_outro_lado(self, c: Cenario) -> None:
        """A ligação é a mesma vista de qualquer ponta: dá para desfazer pelo animal."""
        c.gerir.editar_subcategoria(ADMIN, CAES, RACAO_CAES, "Ração", [])
        assert c.ligadas(PARA_CAES) == set()

    def test_editar_sem_mudar_ligacoes_grava_so_o_nome(self, c: Cenario) -> None:
        c.gerir.editar_subcategoria(ADMIN, RACOES, PARA_CAES, "Ração para cães", [RACAO_CAES])
        (registro,) = c.auditoria()
        assert registro.antes == registro.depois == {"nome": "Ração para cães"}

    def test_autoligacao(self, c: Cenario) -> None:
        with pytest.raises(ValorInvalido) as erro:
            c.gerir.editar_subcategoria(ADMIN, CAES, RACAO_CAES, "Ração", [RACAO_CAES])
        assert erro.value.campo == "ligadas_ids"
        assert c.ligadas(RACAO_CAES) == {PARA_CAES}

    def test_editar_renomeia_sem_mexer_nos_produtos(self, c: Cenario) -> None:
        produto_id = c.com_produto(CAES, RACAO_CAES)
        editada = c.gerir.editar_subcategoria(ADMIN, CAES, RACAO_CAES, "Rações", [PARA_CAES])
        assert editada.quantidade_produtos == 1
        assert c.banco.produtos[produto_id].subcategoria_id == RACAO_CAES

    def test_editar_nome_de_outra_da_categoria(self, c: Cenario) -> None:
        with pytest.raises(RegraVioladaError):
            c.gerir.editar_subcategoria(ADMIN, CAES, RACAO_CAES, "Farmácia", [])

    def test_subcategoria_de_outra_categoria_e_404(self, c: Cenario) -> None:
        """Anti-IDOR: a subcategoria precisa ser da categoria do caminho."""
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.editar_subcategoria(ADMIN, GATOS_ID, RACAO_CAES, "Ração", [])
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.excluir_subcategoria(ADMIN, GATOS_ID, RACAO_CAES)
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.editar_subcategoria(ADMIN, uuid4(), RACAO_CAES, "Ração", [])

    def test_excluir_com_produtos_informa_quantos(self, c: Cenario) -> None:
        c.com_produto(CAES, RACAO_CAES)
        with pytest.raises(RegraVioladaError) as erro:
            c.gerir.excluir_subcategoria(ADMIN, CAES, RACAO_CAES)
        assert erro.value.codigo == "subcategoria_com_produtos"
        assert "1 produto vinculado" in erro.value.mensagem
        assert c.ligadas(RACAO_CAES) == {PARA_CAES}

    def test_excluir_conta_so_os_cadastrados_nela(self, c: Cenario) -> None:
        """Produto da ligada não impede: ele está cadastrado na outra subcategoria."""
        c.com_produto(RACOES, PARA_CAES)
        c.gerir.excluir_subcategoria(ADMIN, CAES, RACAO_CAES)
        assert c.ligadas(PARA_CAES) == set()

    def test_excluir_desfaz_ligacoes_e_audita(self, c: Cenario) -> None:
        c.gerir.excluir_subcategoria(ADMIN, RACOES, PARA_CAES)
        assert not c.banco.categorias[RACOES].possui_subcategoria(PARA_CAES)
        assert c.ligadas(RACAO_CAES) == set()
        exclusao, ligacao = c.auditoria()
        assert exclusao.acao is AcaoAuditoria.EXCLUSAO
        assert exclusao.antes == {"nome": "Ração para cães", "categoria": "Rações"}
        assert ligacao.depois == {"ligada_a": None}

    def test_falha_ao_confirmar_nao_grava_nada(self, c: Cenario) -> None:
        """RNF-20: mudança e auditoria na mesma transação; falhou, nenhuma das duas."""
        c.banco.falhar_proximo_commit = True
        with pytest.raises(ServicoIndisponivel):
            c.gerir.excluir_subcategoria(ADMIN, RACOES, PARA_CAES)
        assert c.banco.categorias[RACOES].possui_subcategoria(PARA_CAES)
        assert c.ligadas(RACAO_CAES) == {PARA_CAES}
        assert c.auditoria() == []


class _RepositorioEspiao(CategoriaRepositoryEmMemoria):
    """Registra a ordem das chamadas que importam para a serialização (ADR-005 2.7)."""

    def __init__(self, banco: BancoEmMemoria, chamadas: list[str]) -> None:
        super().__init__(banco)
        self.chamadas = chamadas

    def bloquear_para_escrita(self) -> None:
        self.chamadas.append("bloquear")

    def listar(self) -> list[Categoria]:
        self.chamadas.append("listar")
        return super().listar()

    def remover_subcategoria(self, subcategoria_id: UUID) -> None:
        self.chamadas.append("remover_subcategoria")
        super().remover_subcategoria(subcategoria_id)


class TestSerializacaoDasEscritas:
    @pytest.fixture
    def espiao(self) -> tuple[GerirCategorias, ListarCategorias, list[str]]:
        banco = BancoEmMemoria.com_taxonomia_inicial()
        chamadas: list[str] = []

        def fabrica() -> UnitOfWorkEmMemoria:
            uow = UnitOfWorkEmMemoria(banco)
            uow.categorias = _RepositorioEspiao(uow._rascunho, chamadas)
            return uow

        return GerirCategorias(fabrica, RelogioFixo(AGORA)), ListarCategorias(fabrica), chamadas

    def test_toda_escrita_bloqueia_antes_de_ler(
        self, espiao: tuple[GerirCategorias, ListarCategorias, list[str]]
    ) -> None:
        gerir, _, chamadas = espiao
        escritas = [
            lambda: gerir.criar_categoria(ADMIN, "Répteis"),
            lambda: gerir.renomear_categoria(ADMIN, CAES, "Cachorros"),
            lambda: gerir.criar_subcategoria(ADMIN, CAES, "Mochilas", []),
            lambda: gerir.editar_subcategoria(ADMIN, CAES, RACAO_CAES, "Ração", []),
            lambda: gerir.excluir_subcategoria(ADMIN, RACOES, PARA_CAES),
            lambda: gerir.excluir_categoria(ADMIN, HIGIENE),
        ]
        for escrita in escritas:
            chamadas.clear()
            escrita()
            assert chamadas[:2] == ["bloquear", "listar"]

    def test_excluir_subcategoria_e_explicito(
        self, espiao: tuple[GerirCategorias, ListarCategorias, list[str]]
    ) -> None:
        gerir, _, chamadas = espiao
        gerir.excluir_subcategoria(ADMIN, RACOES, PARA_CAES)
        assert "remover_subcategoria" in chamadas

    def test_leituras_nao_bloqueiam(
        self, espiao: tuple[GerirCategorias, ListarCategorias, list[str]]
    ) -> None:
        gerir, listar, chamadas = espiao
        gerir.listar()
        listar.executar()
        assert "bloquear" not in chamadas


def _encher(c: Cenario, alvo: UUID, quantas: int) -> None:
    """Liga ``quantas`` subcategorias novas a ``alvo`` direto no banco (estado de partida)."""
    caes = c.banco.categorias[CAES]
    sub_alvo = next(s for x in c.banco.categorias.values() for s in x.subcategorias if s.id == alvo)
    for i in range(quantas):
        ligar(caes.adicionar_subcategoria(NomeSubcategoria(f"Extra {i:02d}")), sub_alvo)


class TestLimiteDeLigacoes:
    def test_ponta_cheia_recusa_nova_ligacao(self, c: Cenario) -> None:
        _encher(c, BELEZA_GATOS, LIGACOES_MAX)
        with pytest.raises(ValorInvalido) as erro:
            c.gerir.criar_subcategoria(ADMIN, HIGIENE, "Perfumes", [BELEZA_GATOS])
        assert erro.value.campo == "ligadas_ids"
        assert c.auditoria() == []

    def test_so_renomear_com_50_ligacoes_vindas_do_outro_lado(self, c: Cenario) -> None:
        _encher(c, BELEZA_GATOS, LIGACOES_MAX)
        atuais = c.ligadas(BELEZA_GATOS)
        assert len(atuais) == LIGACOES_MAX
        gatos = id_categoria_inicial("Gatos")
        editada = c.gerir.editar_subcategoria(ADMIN, gatos, BELEZA_GATOS, "Beleza", list(atuais))
        assert editada.nome == "Beleza"
        assert len(editada.ligadas_ids) == LIGACOES_MAX
