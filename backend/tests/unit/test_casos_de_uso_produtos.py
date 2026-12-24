"""F09, F10 e F13 — casos de uso de produto e imagem (Lote 2B · ADR-008)."""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import timedelta
from uuid import UUID, uuid4

import pytest

from dogmania.adapters.outbound.memoria import (
    ArmazenamentoImagemEmMemoria,
    BancoEmMemoria,
    LimitadorTentativasEmMemoria,
    RelogioFixo,
    UnitOfWorkEmMemoria,
)
from dogmania.application.erros import (
    ArquivoGrande,
    MuitasTentativas,
    ServicoIndisponivel,
    TetoMensalDeFotos,
)
from dogmania.application.ports.inbound.produtos import (
    TAMANHO_MAXIMO_IMAGEM,
    EntradaImagem,
    EntradaProduto,
)
from dogmania.application.ports.outbound.acesso import JanelaLimite
from dogmania.application.ports.outbound.servicos import FormatoImagem, ProcessadorImagemPort
from dogmania.application.use_cases.produtos import (
    LIMITE_ENVIOS_IMAGEM,
    LIMITE_ENVIOS_LOJA,
    EnviarImagem,
    GerirProdutos,
)
from dogmania.domain.auditoria import AcaoAuditoria, TipoItemAuditoria
from dogmania.domain.conta import AdminAutenticado, Papel
from dogmania.domain.erros import DadosInvalidos, ItemNaoEncontrado, ValorInvalido
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import Disponibilidade, ImagemProduto
from tests.fabricas import ADMIN, AGORA, produto

DONO = AdminAutenticado(
    conta_id=UUID("00000000-0000-4000-8000-000000000002"), papel=Papel.SUPER_ADMIN
)
CAES = id_categoria_inicial("Cães")
GATOS = id_categoria_inicial("Gatos")
RACAO_CAES = id_subcategoria_inicial("Cães", "Ração")
RACAO_GATOS = id_subcategoria_inicial("Gatos", "Ração")

ENTRADA = EntradaProduto(
    nome="  Ração Premium ",
    descricao="Saco de 15 kg.",
    preco="199.90",
    categoria_id=CAES,
    subcategoria_id=RACAO_CAES,
    selo="Oferta",
    imagem=EntradaImagem(url="https://cdn.exemplo.com/racao.jpg"),
    disponibilidade=Disponibilidade.A_VENDA,
)


@dataclass
class Cenario:
    banco: BancoEmMemoria
    relogio: RelogioFixo
    imagens: ArmazenamentoImagemEmMemoria
    gerir: GerirProdutos

    def com_legada(self) -> UUID:
        item = produto(self.banco.categorias[CAES])
        item.subcategoria_legada = "Rações Antigas"
        self.banco.semear_produtos(item)
        return item.id


@pytest.fixture
def c() -> Cenario:
    banco = BancoEmMemoria.com_taxonomia_inicial()
    relogio = RelogioFixo(AGORA)
    imagens = ArmazenamentoImagemEmMemoria()
    return Cenario(
        banco, relogio, imagens, GerirProdutos(lambda: UnitOfWorkEmMemoria(banco), imagens, relogio)
    )


class TestCadastrar:
    def test_grava_e_audita_com_a_conta(self, c: Cenario) -> None:
        vista = c.gerir.cadastrar(ADMIN, uuid4(), ENTRADA)
        assert (vista.nome, vista.preco, vista.selo) == ("Ração Premium", "199.90", "Oferta")
        assert vista.categoria.nome == "Cães"
        assert vista.subcategoria is not None and vista.subcategoria.nome == "Ração"
        assert list(c.banco.produtos) == [vista.id]
        [registro] = c.banco.auditoria
        assert registro.acao is AcaoAuditoria.CRIACAO
        assert registro.tipo_item is TipoItemAuditoria.PRODUTO
        assert (registro.conta_id, registro.item_id) == (ADMIN.conta_id, vista.id)
        assert registro.antes is None
        assert registro.depois is not None and registro.depois["preco"] == "199.90"

    def test_mesma_chave_devolve_o_mesmo_produto(self, c: Cenario) -> None:
        chave = uuid4()
        primeiro = c.gerir.cadastrar(ADMIN, chave, ENTRADA)
        segundo = c.gerir.cadastrar(ADMIN, chave, replace(ENTRADA, nome="Outro nome"))
        assert segundo == primeiro
        assert len(c.banco.produtos) == len(c.banco.auditoria) == 1

    def test_erro_nao_prende_a_chave(self, c: Cenario) -> None:
        chave = uuid4()
        with pytest.raises(DadosInvalidos):
            c.gerir.cadastrar(ADMIN, chave, replace(ENTRADA, preco="0"))
        c.banco.falhar_proximo_commit = True
        with pytest.raises(ServicoIndisponivel):
            c.gerir.cadastrar(ADMIN, chave, ENTRADA)
        assert not c.banco.produtos and not c.banco.auditoria
        assert c.gerir.cadastrar(ADMIN, chave, ENTRADA).nome == "Ração Premium"

    def test_informa_todos_os_campos_invalidos_de_uma_vez(self, c: Cenario) -> None:
        ruim = replace(
            ENTRADA,
            nome="a",
            descricao=" ",
            preco="0.00",
            categoria_id=uuid4(),
            imagem=EntradaImagem(url="http://exemplo.com/a.png"),
        )
        with pytest.raises(DadosInvalidos) as erro:
            c.gerir.cadastrar(ADMIN, uuid4(), ruim)
        assert {e.campo for e in erro.value.erros} == {
            "nome",
            "descricao",
            "preco",
            "categoria_id",
            "imagem",
        }

    def test_subcategoria_de_outra_categoria(self, c: Cenario) -> None:
        with pytest.raises(DadosInvalidos) as erro:
            c.gerir.cadastrar(ADMIN, uuid4(), replace(ENTRADA, subcategoria_id=RACAO_GATOS))
        assert [e.campo for e in erro.value.erros] == ["subcategoria_id"]

    def test_chave_de_imagem_precisa_existir(self, c: Cenario) -> None:
        chave = c.imagens.salvar(b"webp", FormatoImagem.WEBP)
        com_arquivo = replace(ENTRADA, imagem=EntradaImagem(chave=chave))
        vista = c.gerir.cadastrar(ADMIN, uuid4(), com_arquivo)
        assert vista.imagem_url == f"/imagens/{chave}"
        for ruim in ("produtos/nunca-enviada.webp", "../etc/passwd"):
            entrada = replace(ENTRADA, imagem=EntradaImagem(chave=ruim))
            with pytest.raises(DadosInvalidos) as erro:
                c.gerir.cadastrar(ADMIN, uuid4(), entrada)
            assert [e.campo for e in erro.value.erros] == ["imagem"]


class TestEditar:
    def test_grava_com_antes_e_depois(self, c: Cenario) -> None:
        criado = c.gerir.cadastrar(ADMIN, uuid4(), ENTRADA)
        c.relogio.avancar(timedelta(hours=1))
        vista = c.gerir.editar(DONO, criado.id, replace(ENTRADA, preco="149.90", selo=None))
        assert (vista.preco, vista.selo) == ("149.90", None)
        assert vista.criado_em == AGORA and vista.atualizado_em == AGORA + timedelta(hours=1)
        registro = c.banco.auditoria[-1]
        assert registro.acao is AcaoAuditoria.EDICAO and registro.conta_id == DONO.conta_id
        assert registro.antes is not None and registro.depois is not None
        assert (registro.antes["preco"], registro.depois["preco"]) == ("199.90", "149.90")

    def test_legada_e_preservada_sem_escolher_outra(self, c: Cenario) -> None:
        vista = c.gerir.editar(ADMIN, c.com_legada(), replace(ENTRADA, subcategoria_id=None))
        assert vista.subcategoria_legada == "Rações Antigas"

    def test_legada_sai_ao_escolher_outra(self, c: Cenario) -> None:
        vista = c.gerir.editar(ADMIN, c.com_legada(), ENTRADA)
        assert vista.subcategoria_legada is None
        assert vista.subcategoria is not None and vista.subcategoria.id == RACAO_CAES

    def test_legada_sai_ao_trocar_a_categoria(self, c: Cenario) -> None:
        outra = replace(ENTRADA, categoria_id=GATOS, subcategoria_id=None)
        assert c.gerir.editar(ADMIN, c.com_legada(), outra).subcategoria_legada is None

    def test_aplica_a_disponibilidade_enviada(self, c: Cenario) -> None:
        criado = c.gerir.cadastrar(ADMIN, uuid4(), ENTRADA)
        fora = replace(ENTRADA, disponibilidade=Disponibilidade.SEM_ESTOQUE)
        vista = c.gerir.editar(ADMIN, criado.id, fora)
        assert vista.disponibilidade is Disponibilidade.SEM_ESTOQUE

    def test_foto_ja_guardada_nao_depende_do_arquivo(self, c: Cenario) -> None:
        """Volume fora do ar: mudar o preço continua possível (ADR-008 2.8)."""
        chave = c.imagens.salvar(b"webp", FormatoImagem.WEBP)
        com_foto = replace(ENTRADA, imagem=EntradaImagem(chave=chave))
        criado = c.gerir.cadastrar(ADMIN, uuid4(), com_foto)
        c.imagens.arquivos.clear()
        vista = c.gerir.editar(ADMIN, criado.id, replace(com_foto, preco="10.00"))
        assert (vista.preco, vista.imagem.chave) == ("10.00", chave)
        outra = replace(com_foto, imagem=EntradaImagem(chave="produtos/outra.webp"))
        with pytest.raises(DadosInvalidos):
            c.gerir.editar(ADMIN, criado.id, outra)

    def test_produto_inexistente(self, c: Cenario) -> None:
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.editar(ADMIN, uuid4(), ENTRADA)
        with pytest.raises(ItemNaoEncontrado):
            c.gerir.obter(uuid4())

    def test_falha_ao_confirmar_nao_muda_nada(self, c: Cenario) -> None:
        criado = c.gerir.cadastrar(ADMIN, uuid4(), ENTRADA)
        c.banco.falhar_proximo_commit = True
        with pytest.raises(ServicoIndisponivel):
            c.gerir.editar(ADMIN, criado.id, replace(ENTRADA, preco="1.00"))
        assert c.gerir.obter(criado.id) == criado
        assert len(c.banco.auditoria) == 1


def test_imagem_invalida_guardada_aparece_no_painel_e_exige_correcao(c: Cenario) -> None:
    """ADR-008 2.1."""
    item = produto(c.banco.categorias[CAES])
    item.imagem = ImagemProduto.guardada("javascript:alert(1)", None)
    c.banco.semear_produtos(item)
    vista = c.gerir.obter(item.id)
    assert vista.imagem_url == ""
    assert vista.imagem == EntradaImagem(url="javascript:alert(1)")
    with pytest.raises(DadosInvalidos):
        c.gerir.editar(ADMIN, item.id, replace(ENTRADA, imagem=vista.imagem))
    assert c.gerir.editar(ADMIN, item.id, ENTRADA).imagem_url.startswith("https://")


class ProcessadorFalso(ProcessadorImagemPort):
    def regravar(self, conteudo: bytes) -> bytes:
        if conteudo == b"ruim":
            raise ValorInvalido("arquivo", "não é uma imagem.")
        return b"regravado"


class TestEnviarImagem:
    @pytest.fixture
    def enviar(self, c: Cenario) -> EnviarImagem:
        return EnviarImagem(
            ProcessadorFalso(), c.imagens, LimitadorTentativasEmMemoria(), c.relogio
        )

    def test_guarda_so_a_versao_regravada(self, c: Cenario, enviar: EnviarImagem) -> None:
        guardada = enviar.executar(ADMIN, b"original")
        assert c.imagens.arquivos == {guardada.chave: b"regravado"}
        assert guardada.url == f"/imagens/{guardada.chave}"

    def test_vazio_invalido_e_grande(self, c: Cenario, enviar: EnviarImagem) -> None:
        for conteudo in (b"", b"ruim"):
            with pytest.raises(ValorInvalido) as erro:
                enviar.executar(ADMIN, conteudo)
            assert erro.value.campo == "arquivo"
        enviar.executar(ADMIN, b"a" * TAMANHO_MAXIMO_IMAGEM)
        with pytest.raises(ArquivoGrande):
            enviar.executar(ADMIN, b"a" * (TAMANHO_MAXIMO_IMAGEM + 1))
        assert len(c.imagens.arquivos) == 1

    def test_limite_por_conta_e_temporario(self, c: Cenario, enviar: EnviarImagem) -> None:
        for _ in range(LIMITE_ENVIOS_IMAGEM.limite):
            enviar.executar(ADMIN, b"x")
        with pytest.raises(MuitasTentativas):
            enviar.executar(ADMIN, b"x")
        enviar.executar(DONO, b"x")
        c.relogio.avancar(LIMITE_ENVIOS_IMAGEM.janela)
        enviar.executar(ADMIN, b"x")

    def test_teto_do_mes_soma_todas_as_contas(self, c: Cenario, enviar: EnviarImagem) -> None:
        """ADR-013 2.5: 1.800 em 31 dias, abaixo dos 2.000 grátis da Vercel."""
        assert JanelaLimite(1800, timedelta(days=31)) == LIMITE_ENVIOS_LOJA
        for n in range(LIMITE_ENVIOS_LOJA.limite):
            if n % LIMITE_ENVIOS_IMAGEM.limite == 0:
                c.relogio.avancar(LIMITE_ENVIOS_IMAGEM.janela)
            enviar.executar(DONO if n % 2 else ADMIN, b"x")
        c.relogio.avancar(LIMITE_ENVIOS_IMAGEM.janela)
        for conta in (ADMIN, DONO):
            with pytest.raises(TetoMensalDeFotos):
                enviar.executar(conta, b"x")
        assert len(c.imagens.arquivos) == LIMITE_ENVIOS_LOJA.limite
        c.relogio.avancar(LIMITE_ENVIOS_LOJA.janela)
        enviar.executar(ADMIN, b"x")

    def test_arquivo_recusado_nao_gasta_o_teto(
        self, c: Cenario, enviar: EnviarImagem, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            "dogmania.application.use_cases.produtos.LIMITE_ENVIOS_LOJA",
            JanelaLimite(1, timedelta(days=31)),
        )
        for conteudo in (b"", b"ruim"):
            with pytest.raises(ValorInvalido):
                enviar.executar(ADMIN, conteudo)
        enviar.executar(ADMIN, b"x")
        with pytest.raises(TetoMensalDeFotos):
            enviar.executar(ADMIN, b"x")

    def test_envio_que_falha_ao_guardar_conta_no_teto(
        self, c: Cenario, enviar: EnviarImagem, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """O arquivo pode ter chegado à Vercel mesmo sem resposta: a cota já foi gasta."""

        def falhar(*_: object) -> str:
            raise OSError

        monkeypatch.setattr(
            "dogmania.application.use_cases.produtos.LIMITE_ENVIOS_LOJA",
            JanelaLimite(1, timedelta(days=31)),
        )
        monkeypatch.setattr(c.imagens, "salvar", falhar)
        with pytest.raises(ServicoIndisponivel):
            enviar.executar(ADMIN, b"x")
        with pytest.raises(TetoMensalDeFotos):
            enviar.executar(ADMIN, b"x")
