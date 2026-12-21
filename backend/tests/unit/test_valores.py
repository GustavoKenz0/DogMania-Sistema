"""Value Objects do domínio — RN-06, RN-07, RN-08, RN-10, RN-11, RN-13, RN-14, RN-18."""

from decimal import Decimal

import pytest

from dogmania.domain.erros import ValorInvalido
from dogmania.domain.valores import (
    Descricao,
    Disponibilidade,
    ImagemProduto,
    NomeCategoria,
    NomeProduto,
    NomeSubcategoria,
    Preco,
    Selo,
)


class TestNomeProduto:
    def test_remove_espacos_de_borda(self) -> None:
        assert NomeProduto("  Ração Golden 15 kg  ").valor == "Ração Golden 15 kg"

    @pytest.mark.parametrize("texto", ["ab", "a" * 150])
    def test_aceita_limites(self, texto: str) -> None:
        assert NomeProduto(texto).valor == texto

    @pytest.mark.parametrize("texto", ["", "   ", "a", " a ", "a" * 151])
    def test_recusa_fora_dos_limites(self, texto: str) -> None:
        with pytest.raises(ValorInvalido) as erro:
            NomeProduto(texto)
        assert erro.value.campo == "nome"


class TestDescricao:
    def test_aceita_5000_caracteres(self) -> None:
        assert len(Descricao("x" * 5000).valor) == 5000

    @pytest.mark.parametrize("texto", ["", "   ", "x" * 5001])
    def test_recusa_vazia_ou_acima_do_limite(self, texto: str) -> None:
        with pytest.raises(ValorInvalido) as erro:
            Descricao(texto)
        assert erro.value.campo == "descricao"


class TestPreco:
    @pytest.mark.parametrize(
        ("entrada", "esperado"),
        [("0.01", "0.01"), ("10", "10.00"), ("199.9", "199.90"), ("500000.00", "500000.00")],
    )
    def test_aceita_valores_validos_sem_arredondar(self, entrada: str, esperado: str) -> None:
        assert str(Preco(entrada).valor) == esperado

    def test_aceita_decimal_e_inteiro(self) -> None:
        assert Preco(Decimal("12.34")).valor == Decimal("12.34")
        assert Preco(5).valor == Decimal("5.00")

    @pytest.mark.parametrize(
        "entrada", ["0", "0.00", "-1", "500000.01", "1.999", "abc", "", "NaN", "Infinity"]
    )
    def test_recusa_invalidos(self, entrada: str) -> None:
        with pytest.raises(ValorInvalido) as erro:
            Preco(entrada)
        assert erro.value.campo == "preco"

    def test_recusa_float_para_nao_perder_precisao(self) -> None:
        with pytest.raises(ValorInvalido):
            Preco(0.1)  # type: ignore[arg-type]

    def test_formata_em_reais(self) -> None:
        assert Preco("1234.5").em_reais() == "R$ 1.234,50"
        assert Preco("500000").em_reais() == "R$ 500.000,00"
        assert Preco("0.99").em_reais() == "R$ 0,99"

    def test_igualdade_por_valor(self) -> None:
        assert Preco("10") == Preco("10.00")


class TestSelo:
    def test_vazio_vira_ausente(self) -> None:
        assert Selo.opcional(None) is None
        assert Selo.opcional("   ") is None

    def test_aceita_30_caracteres(self) -> None:
        selo = Selo.opcional("x" * 30)
        assert selo is not None and len(selo.valor) == 30

    def test_recusa_31_caracteres(self) -> None:
        with pytest.raises(ValorInvalido) as erro:
            Selo.opcional("x" * 31)
        assert erro.value.campo == "selo"


class TestNomeCategoria:
    def test_compara_sem_caixa(self) -> None:
        assert NomeCategoria("Cães").chave == NomeCategoria("  CÃES ").chave

    @pytest.mark.parametrize("texto", ["Todos", "todos", " TODOS "])
    def test_recusa_todos(self, texto: str) -> None:
        with pytest.raises(ValorInvalido) as erro:
            NomeCategoria(texto)
        assert erro.value.campo == "nome"

    @pytest.mark.parametrize("texto", ["", " ", "a", "a" * 81])
    def test_recusa_fora_dos_limites(self, texto: str) -> None:
        with pytest.raises(ValorInvalido):
            NomeCategoria(texto)


class TestNomeSubcategoria:
    @pytest.mark.parametrize("texto", ["Ra", "a" * 80])
    def test_aceita_de_2_a_80(self, texto: str) -> None:
        assert NomeSubcategoria(texto).valor == texto

    @pytest.mark.parametrize("texto", ["", "a", "a" * 81])
    def test_recusa_fora_dos_limites(self, texto: str) -> None:
        with pytest.raises(ValorInvalido):
            NomeSubcategoria(texto)


class TestImagemProduto:
    def test_aceita_url_https(self) -> None:
        imagem = ImagemProduto.por_url("https://exemplo.com.br/racao.webp")
        assert imagem.url == "https://exemplo.com.br/racao.webp"
        assert imagem.chave is None

    @pytest.mark.parametrize(
        "url",
        [
            "http://exemplo.com/a.png",
            "javascript:alert(1)",
            "https://",
            "ftp://exemplo.com/a.png",
            "https://exemplo.com/" + "a" * 2048,
            "",
            "https://loja:senha@exemplo.com/a.png",
            "https://loja@exemplo.com/a.png",
            "https://exemplo.com\\@outro.com/a.png",
            "https://exemplo.com/a\n.png",
            "ht\ttps://exemplo.com/a.png",
            "https://exemplo.com/a\x00.png",
            "https://[exemplo.com/a.png",
            "https://exem plo.com/a.png",
            "https://exemplo.com:porta/a.png",
        ],
    )
    def test_recusa_url_que_nao_e_https_completa(self, url: str) -> None:
        with pytest.raises(ValorInvalido) as erro:
            ImagemProduto.por_url(url)
        assert erro.value.campo == "imagem"

    def test_guardada_nao_valida_mas_sabe_que_e_invalida(self) -> None:
        """ADR-008 2.1: registro antigo não derruba a leitura."""
        assert not ImagemProduto.guardada("javascript:alert(1)", None).valida
        assert not ImagemProduto.guardada(None, "../etc/passwd").valida
        assert ImagemProduto.guardada("https://exemplo.com/a.png", None).valida
        assert ImagemProduto.guardada(None, "produtos/abc.webp").valida

    def test_aceita_chave_de_arquivo_armazenado(self) -> None:
        imagem = ImagemProduto.armazenada("produtos/abc.webp")
        assert imagem.chave == "produtos/abc.webp"
        assert imagem.url is None

    @pytest.mark.parametrize("chave", ["", "../etc/passwd", "/abs.webp", "a b.webp"])
    def test_recusa_chave_insegura(self, chave: str) -> None:
        with pytest.raises(ValorInvalido):
            ImagemProduto.armazenada(chave)


@pytest.mark.parametrize("tipo", [NomeProduto, Descricao, Selo, NomeCategoria])
def test_caractere_nulo_e_recusado_antes_do_banco(tipo: type) -> None:
    """O PostgreSQL não guarda o caractere nulo: sem isto a gravação viraria 503."""
    with pytest.raises(ValorInvalido):
        tipo("Ra\x00ção")


def test_disponibilidade_tem_so_dois_estados() -> None:
    assert {d.value for d in Disponibilidade} == {"a_venda", "sem_estoque"}
