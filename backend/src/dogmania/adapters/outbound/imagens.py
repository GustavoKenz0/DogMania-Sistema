"""Imagens de produto: regravação com Pillow e arquivos em disco (F13 · ADR-008 2.5)."""

from __future__ import annotations

import logging
import os
import secrets
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

from dogmania.application.ports.outbound.servicos import (
    ArmazenamentoImagemPort,
    FormatoImagem,
    ProcessadorImagemPort,
)
from dogmania.domain.erros import ValorInvalido
from dogmania.domain.valores import ImagemProduto

log = logging.getLogger(__name__)

FORMATOS_ACEITOS = ("JPEG", "PNG", "WEBP")  # RN-14
# O JPEG decodifica já reduzido; PNG e WebP ocupam a memória da imagem inteira.
PIXELS_MAXIMO = 25_000_000
PIXELS_MAXIMO_JPEG = 50_000_000
# Um JPEG progressivo comum tem cerca de 10 varreduras. Cada uma repassa a imagem inteira.
VARREDURAS_MAXIMO = 100
# Num celular comum, a foto do produto ocupa cerca de 1.000 pixels de tela (RNF-05, ADR-008 2.5).
LADO_MAXIMO = 1_000
QUALIDADE_WEBP = 82
PROCESSAMENTOS_SIMULTANEOS = 1
# Quem espera ocupa uma thread que o site público também usa: fila curta e com prazo.
ESPERAS_SIMULTANEAS = 4
ESPERA_MAXIMA_S = 5.0
_PASTA = "produtos"


def _pixels_demais() -> ValorInvalido:
    return ValorInvalido(
        "arquivo", "a imagem tem pixels demais. Reduza o tamanho dela e envie de novo."
    )


class ProcessadorImagemPillow(ProcessadorImagemPort):
    """O conteúdo decide o formato. A saída é uma imagem nova, só com os pixels."""

    def __init__(self) -> None:
        self._vagas = threading.BoundedSemaphore(PROCESSAMENTOS_SIMULTANEOS)
        self._fila = threading.BoundedSemaphore(PROCESSAMENTOS_SIMULTANEOS + ESPERAS_SIMULTANEAS)

    @contextmanager
    def _vaga(self) -> Iterator[None]:
        if not self._fila.acquire(blocking=False):
            raise TimeoutError("fila de imagens cheia")
        try:
            if not self._vagas.acquire(timeout=ESPERA_MAXIMA_S):
                raise TimeoutError("prazo de espera da fila de imagens")
            try:
                yield
            finally:
                self._vagas.release()
        finally:
            self._fila.release()

    def regravar(self, conteudo: bytes) -> bytes:
        with self._vaga():
            try:
                return self._converter(conteudo)
            except (ValorInvalido, MemoryError):
                raise
            except Image.DecompressionBombError as erro:
                raise _pixels_demais() from erro
            except Exception as erro:
                # Um arquivo quebrado faz o Pillow levantar tipos variados (OSError, SyntaxError,
                # struct.error...). Não há disco nem rede aqui: a causa é sempre o arquivo.
                log.info("imagem recusada: %s", type(erro).__name__)
                raise ValorInvalido(
                    "arquivo", "o conteúdo não é uma imagem JPG, PNG ou WebP válida."
                ) from erro

    @staticmethod
    def _converter(conteudo: bytes) -> bytes:
        with Image.open(BytesIO(conteudo), formats=FORMATOS_ACEITOS) as original:
            largura, altura = original.size
            jpeg = original.format in ("JPEG", "MPO")
            if largura * altura > (PIXELS_MAXIMO_JPEG if jpeg else PIXELS_MAXIMO):
                raise _pixels_demais()
            if jpeg and conteudo.count(b"\xff\xda") > VARREDURAS_MAXIMO:
                raise ValorInvalido(
                    "arquivo", "o JPEG tem varreduras demais. Salve a imagem de novo e envie."
                )
            # No JPEG, já decodifica menor; nos outros formatos não faz nada.
            original.draft("RGB", (LADO_MAXIMO, LADO_MAXIMO))
            original.load()
            fonte: Image.Image = original
            if fonte.mode.startswith("I"):
                # Cinza de 16 bits: ``convert`` cortaria em 255 e a foto sairia branca.
                fonte = fonte.convert("I").point(lambda v: v * (1 / 256) + 0).convert("L")
            modo = "RGBA" if fonte.has_transparency_data else "RGB"
            # Copiar só quando precisa, e reduzir antes de girar: cada cópia de uma imagem no
            # limite de pixels ocupa cerca de 100 MB.
            imagem = fonte if fonte.mode == modo else fonte.convert(modo)
            imagem.thumbnail((LADO_MAXIMO, LADO_MAXIMO))
            ImageOps.exif_transpose(imagem, in_place=True)
            imagem.info.clear()  # ICC e XMP iriam junto na gravação
            saida = BytesIO()
            imagem.save(saida, "WEBP", quality=QUALIDADE_WEBP)
            return saida.getvalue()


class ArmazenamentoImagemEmDisco(ArmazenamentoImagemPort):
    """Arquivos no volume que o Caddy serve em ``/imagens`` (ADR-001)."""

    def __init__(self, raiz: Path) -> None:
        self._raiz = raiz

    def _caminho(self, chave: str) -> Path:
        """Só chaves no formato seguro viram caminho: sem ``..``, sem barra inicial."""
        ImagemProduto.armazenada(chave)
        return self._raiz / chave

    def salvar(self, conteudo: bytes, formato: FormatoImagem) -> str:
        chave = f"{_PASTA}/{secrets.token_hex(16)}.{formato.value}"
        destino = self._caminho(chave)
        destino.parent.mkdir(parents=True, exist_ok=True)
        temporario = destino.with_name(f".{destino.name}.tmp")
        try:
            with temporario.open("xb") as arquivo:
                arquivo.write(conteudo)
                arquivo.flush()
                os.fsync(arquivo.fileno())
            os.replace(temporario, destino)
        except BaseException:
            temporario.unlink(missing_ok=True)
            raise
        return chave

    def existe(self, chave: str) -> bool:
        try:
            return self._caminho(chave).is_file()
        except ValorInvalido:
            return False

    def remover(self, chave: str) -> None:
        self._caminho(chave).unlink(missing_ok=True)

    def url_publica(self, chave: str) -> str:
        return url_publica(chave)


class ArmazenamentoImagemNaoConfigurado(ArmazenamentoImagemPort):
    """Com banco e sem diretório: o envio falha (503) e a tela oferece o endereço HTTPS."""

    def salvar(self, conteudo: bytes, formato: FormatoImagem) -> str:
        raise OSError("armazenamento desligado: defina DOGMANIA_DIRETORIO_IMAGENS")

    def existe(self, chave: str) -> bool:
        return False

    def remover(self, chave: str) -> None:
        """Não há arquivo para remover."""

    def url_publica(self, chave: str) -> str:
        return url_publica(chave)


def url_publica(chave: str) -> str:
    return f"/imagens/{chave}"
