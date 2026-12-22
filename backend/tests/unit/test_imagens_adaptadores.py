"""F13 — Pillow e disco (ADR-008 2.5). O conteúdo decide, nunca a extensão."""

from __future__ import annotations

import threading
from datetime import timedelta
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest
from PIL import Image, ImageFile
from PIL.PngImagePlugin import PngInfo
from pydantic import SecretStr

from dogmania.adapters.outbound import imagens
from dogmania.adapters.outbound.imagens import (
    ArmazenamentoImagemEmDisco,
    ArmazenamentoImagemNaoConfigurado,
    ProcessadorImagemPillow,
)
from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.outbound.acesso import JanelaLimite
from dogmania.application.ports.outbound.servicos import FormatoImagem
from dogmania.application.use_cases.produtos import LIMITE_ENVIOS_IMAGEM
from dogmania.bootstrap import montar_container, montar_container_em_memoria
from dogmania.config.configuracoes import Configuracoes
from dogmania.domain.erros import ValorInvalido
from dogmania.domain.valores import ImagemProduto
from tests.fabricas import ADMIN


def arquivo(
    formato: str = "PNG",
    tamanho: tuple[int, int] = (40, 20),
    modo: str = "RGB",
    cor: Any = "red",
    **opcoes: Any,
) -> bytes:
    saida = BytesIO()
    Image.new(modo, tamanho, cor).save(saida, formato, **opcoes)
    return saida.getvalue()


def abrir(conteudo: bytes) -> Image.Image:
    return Image.open(BytesIO(conteudo))


class TestProcessador:
    @pytest.mark.parametrize("formato", ["PNG", "JPEG", "WEBP"])
    def test_regrava_em_webp(self, formato: str) -> None:
        imagem = abrir(ProcessadorImagemPillow().regravar(arquivo(formato)))
        assert (imagem.format, imagem.size) == ("WEBP", (40, 20))

    @pytest.mark.parametrize(
        "conteudo",
        [
            b"<html><script>alert(1)</script></html>",
            b"<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>",
            b"MZ\x90\x00 programa",
            b"\x89PNG\r\n\x1a\n" + b"\x00" * 50,
            arquivo("GIF"),
            arquivo("BMP"),
            arquivo("JPEG", (400, 400))[:400],
        ],
        ids=["html", "svg", "exe", "assinatura-falsa", "gif", "bmp", "cortado"],
    )
    def test_recusa_o_que_nao_e_imagem_aceita(self, conteudo: bytes) -> None:
        with pytest.raises(ValorInvalido) as erro:
            ProcessadorImagemPillow().regravar(conteudo)
        assert erro.value.campo == "arquivo"

    def test_remove_metadados_e_lixo_no_fim(self) -> None:
        exif = Image.Exif()
        exif[0x010E] = "LOCAL-SECRETO"
        texto = PngInfo()
        texto.add_text("Comment", "LOCAL-SECRETO")
        for original in (
            arquivo("JPEG", exif=exif, icc_profile=b"LOCAL-SECRETO"),
            arquivo("PNG", exif=exif, pnginfo=texto, icc_profile=b"LOCAL-SECRETO"),
            arquivo("WEBP", exif=exif, xmp=b"LOCAL-SECRETO", icc_profile=b"LOCAL-SECRETO"),
            arquivo("PNG") + b"<script>LOCAL-SECRETO</script>",
        ):
            novo = ProcessadorImagemPillow().regravar(original)
            assert b"LOCAL-SECRETO" not in novo
            assert b"<script>" not in novo
            assert not abrir(novo).getexif()

    def test_aplica_a_rotacao_do_exif(self) -> None:
        exif = Image.Exif()
        exif[0x0112] = 6  # celular na vertical
        novo = ProcessadorImagemPillow().regravar(arquivo("JPEG", (40, 20), exif=exif))
        assert abrir(novo).size == (20, 40)

    def test_reduz_sem_distorcer(self) -> None:
        novo = ProcessadorImagemPillow().regravar(arquivo("JPEG", (4000, 2000)))
        assert abrir(novo).size == (1600, 800)

    def test_mantem_transparencia(self) -> None:
        original = arquivo("PNG", modo="RGBA", cor=(255, 0, 0, 0))
        novo = abrir(ProcessadorImagemPillow().regravar(original))
        assert novo.convert("RGBA").getchannel("A").getextrema() == (0, 0)

    @pytest.mark.parametrize(("modo", "cor"), [("P", 1), ("L", 10), ("CMYK", (1, 2, 3, 4))])
    def test_aceita_outros_modos_de_cor(self, modo: str, cor: Any) -> None:
        formato = "JPEG" if modo == "CMYK" else "PNG"
        novo = ProcessadorImagemPillow().regravar(arquivo(formato, modo=modo, cor=cor))
        assert abrir(novo).format == "WEBP"

    def test_cinza_de_16_bits_mantem_os_tons(self) -> None:
        original = Image.new("I;16", (80, 20))
        for x in range(80):
            for y in range(20):
                original.putpixel((x, y), 65535 * x // 79)
        saida = BytesIO()
        original.save(saida, "PNG")
        novo = abrir(ProcessadorImagemPillow().regravar(saida.getvalue())).convert("L")
        tons = [novo.getpixel((x, 10)) for x in (2, 40, 77)]
        assert tons == [pytest.approx(esperado, abs=12) for esperado in (6, 129, 248)]

    def test_animacao_vira_um_quadro(self) -> None:
        quadros = [Image.new("RGB", (10, 10), cor) for cor in ("red", "blue")]
        saida = BytesIO()
        quadros[0].save(saida, "WEBP", save_all=True, append_images=quadros[1:])
        novo = abrir(ProcessadorImagemPillow().regravar(saida.getvalue()))
        assert getattr(novo, "n_frames", 1) == 1

    @staticmethod
    def _sem_decodificar(monkeypatch: pytest.MonkeyPatch) -> None:
        def proibido(*_: object) -> None:
            raise AssertionError("decodificou antes de conferir os pixels")

        monkeypatch.setattr(Image.Image, "load", proibido)
        monkeypatch.setattr(ImageFile.ImageFile, "load", proibido)

    def test_bomba_de_pixels_e_recusada_antes_de_decodificar(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        bomba = arquivo("PNG", (10_000, 5_001), modo="1", cor=0)
        assert len(bomba) < 100_000
        self._sem_decodificar(monkeypatch)
        with pytest.raises(ValorInvalido, match="pixels"):
            ProcessadorImagemPillow().regravar(bomba)

    def test_jpeg_acima_de_50_milhoes_de_pixels(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """Cabeçalho forjado: 10.000 × 5.001 = 50.010.000 pixels, sem decodificar nada."""
        jpeg = bytearray(arquivo("JPEG", (16, 16)))
        sof = jpeg.index(b"\xff\xc0")
        jpeg[sof + 5 : sof + 9] = (5_001).to_bytes(2, "big") + (10_000).to_bytes(2, "big")
        self._sem_decodificar(monkeypatch)
        with pytest.raises(ValorInvalido, match="pixels"):
            ProcessadorImagemPillow().regravar(bytes(jpeg))

    def test_limite_de_varreduras_e_exato(self) -> None:
        jpeg = arquivo("JPEG", (64, 64), progressive=True)
        inicio, fim = jpeg.index(b"\xff\xda"), len(jpeg) - 2
        ultima = jpeg.rindex(b"\xff\xda")
        proprias = jpeg.count(b"\xff\xda")

        def com(total: int) -> bytes:
            return jpeg[:fim] + jpeg[ultima:fim] * (total - proprias) + jpeg[fim:]

        assert inicio < ultima
        with pytest.raises(ValorInvalido, match="varreduras"):
            ProcessadorImagemPillow().regravar(com(imagens.VARREDURAS_MAXIMO + 1))
        try:
            ProcessadorImagemPillow().regravar(com(imagens.VARREDURAS_MAXIMO))
        except ValorInvalido as erro:
            assert "varreduras" not in str(erro)

    def test_limites_aprovados(self) -> None:
        """ADR-008 2.5: números fixos, para uma troca acidental aparecer."""
        assert (imagens.PIXELS_MAXIMO_JPEG, imagens.PIXELS_MAXIMO) == (50_000_000, 25_000_000)
        assert (imagens.VARREDURAS_MAXIMO, imagens.ESPERAS_SIMULTANEAS) == (100, 4)
        assert JanelaLimite(60, timedelta(minutes=10)) == LIMITE_ENVIOS_IMAGEM

    @pytest.mark.parametrize("formato", ["PNG", "WEBP"])
    def test_teto_de_pixels_menor_fora_do_jpeg(self, formato: str) -> None:
        """PNG e WebP não decodificam reduzido: poucos bytes ocupariam centenas de MB."""
        with pytest.raises(ValorInvalido, match="pixels"):
            ProcessadorImagemPillow().regravar(arquivo(formato, (5001, 5000)))
        ProcessadorImagemPillow().regravar(arquivo("JPEG", (5001, 5000)))

    def test_jpeg_com_varreduras_demais_e_recusado(self) -> None:
        """Cada varredura repassa a imagem inteira: milhares delas prendem a CPU por minutos."""
        jpeg = arquivo("JPEG", (64, 64), progressive=True)
        inicio = jpeg.index(b"\xff\xda")
        forjado = jpeg[:inicio] + jpeg[inicio:-2] * 101 + jpeg[-2:]
        with pytest.raises(ValorInvalido, match="varreduras"):
            ProcessadorImagemPillow().regravar(forjado)
        assert ProcessadorImagemPillow().regravar(jpeg)

    def test_fila_cheia_recusa_na_hora_e_a_espera_tem_prazo(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Quem espera ocupa uma thread do site: a fila tem tamanho e prazo."""
        comecou, liberar = threading.Event(), threading.Event()

        def lento(_: bytes) -> bytes:
            comecou.set()
            liberar.wait(10)
            return b"webp"

        processador = ProcessadorImagemPillow()
        monkeypatch.setattr(processador, "_converter", lento)
        primeira = threading.Thread(target=processador.regravar, args=(b"1",))
        primeira.start()
        try:
            assert comecou.wait(5)
            monkeypatch.setattr(imagens, "ESPERA_MAXIMA_S", 0.05)
            with pytest.raises(TimeoutError, match="prazo"):
                processador.regravar(b"2")
            for _ in range(imagens.ESPERAS_SIMULTANEAS):
                processador._fila.acquire()
            with pytest.raises(TimeoutError, match="cheia"):
                processador.regravar(b"3")
            processador._fila.release(imagens.ESPERAS_SIMULTANEAS)
        finally:
            liberar.set()
            primeira.join(5)
        assert processador.regravar(b"4") == b"webp"  # a vaga e a fila foram devolvidas


class TestMontagem:
    """ADR-008 2.8: onde as imagens ficam depende da configuração."""

    def test_com_diretorio_grava_em_disco(self, tmp_path: Path) -> None:
        config = Configuracoes(ambiente="teste", diretorio_imagens=tmp_path)
        guardada = montar_container_em_memoria(config).enviar_imagem.executar(ADMIN, arquivo("PNG"))
        assert (tmp_path / guardada.chave).is_file()

    def test_com_banco_e_sem_diretorio_o_envio_fica_desligado(self) -> None:
        config = Configuracoes(
            ambiente="teste", database_url=SecretStr("postgresql+psycopg://x@y/z")
        )
        with pytest.raises(ServicoIndisponivel):
            montar_container(config).enviar_imagem.executar(ADMIN, arquivo("PNG"))

    def test_limite_de_tentativas_sem_banco_responde_indisponivel(self) -> None:
        """ADR-012: o limite fica no banco; a falha dele não pode virar erro 500 no login."""
        container = montar_container(
            Configuracoes(ambiente="teste", database_url=SecretStr("postgresql+psycopg://x@y/z"))
        )
        with pytest.raises(ServicoIndisponivel):
            container.entrar.executar("a@exemplo.com", "senha-qualquer-1", "203.0.113.1")
        with pytest.raises(ServicoIndisponivel):
            container.pedir_recuperacao.executar("a@exemplo.com", "203.0.113.1")


class TestDisco:
    def test_salva_confere_e_remove(self, tmp_path: Path) -> None:
        disco = ArmazenamentoImagemEmDisco(tmp_path)
        chave = disco.salvar(b"webp", FormatoImagem.WEBP)
        assert ImagemProduto.armazenada(chave).chave == chave
        assert (tmp_path / chave).read_bytes() == b"webp"
        assert [p.name for p in (tmp_path / "produtos").iterdir()] == [chave.split("/")[1]]
        assert disco.existe(chave)
        assert disco.url_publica(chave) == f"/imagens/{chave}"
        disco.remover(chave)
        disco.remover(chave)
        assert not disco.existe(chave)

    @pytest.mark.parametrize("chave", ["../fora.webp", "/etc/passwd", "produtos/../../fora.webp"])
    def test_nunca_sai_do_diretorio(self, tmp_path: Path, chave: str) -> None:
        raiz = tmp_path / "imagens"
        raiz.mkdir()
        (tmp_path / "fora.webp").write_bytes(b"segredo")
        disco = ArmazenamentoImagemEmDisco(raiz)
        assert not disco.existe(chave)
        with pytest.raises(ValorInvalido):
            disco.remover(chave)
        assert (tmp_path / "fora.webp").exists()

    def test_falha_nao_deixa_arquivo_pela_metade(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        def falhar(*_: object) -> None:
            raise OSError("disco cheio")

        monkeypatch.setattr("os.replace", falhar)
        with pytest.raises(OSError, match="disco cheio"):
            ArmazenamentoImagemEmDisco(tmp_path).salvar(b"x", FormatoImagem.WEBP)
        assert not list((tmp_path / "produtos").iterdir())

    def test_nao_configurado(self) -> None:
        desligado = ArmazenamentoImagemNaoConfigurado()
        with pytest.raises(OSError, match="DOGMANIA_DIRETORIO_IMAGENS"):
            desligado.salvar(b"x", FormatoImagem.WEBP)
        assert not desligado.existe("produtos/a.webp")
