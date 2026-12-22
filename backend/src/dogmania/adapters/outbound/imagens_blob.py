"""Imagens de produto no Vercel Blob (F13 · ADR-012). As credenciais o SDK lê do ambiente."""

from __future__ import annotations

import secrets

from httpx2 import HTTPError
from vercel.blob import errors, sync

from dogmania.application.ports.outbound.servicos import ArmazenamentoImagemPort, FormatoImagem
from dogmania.domain.erros import ValorInvalido
from dogmania.domain.valores import ImagemProduto

_PASTA = "produtos"
# A chave é aleatória e o arquivo nunca muda: pode ficar guardado por 1 ano.
_CACHE_S = 31_536_000


class ArmazenamentoImagemVercelBlob(ArmazenamentoImagemPort):
    def __init__(self, loja: str) -> None:
        self._base = f"https://{loja.removeprefix('store_').lower()}.public.blob.vercel-storage.com"

    def salvar(self, conteudo: bytes, formato: FormatoImagem) -> str:
        chave = f"{_PASTA}/{secrets.token_hex(16)}.{formato.value}"
        try:
            sync.put_blob(
                chave,
                conteudo,
                access="public",
                content_type=f"image/{formato.value}",
                cache_control_max_age=_CACHE_S,
            )
        except (errors.BlobError, HTTPError) as erro:
            raise OSError("o Vercel Blob recusou ou não respondeu ao envio") from erro
        return chave

    def existe(self, chave: str) -> bool:
        try:
            ImagemProduto.armazenada(chave)
            sync.head_blob(chave)
        except (ValorInvalido, errors.BlobNotFoundError):
            return False
        except (errors.BlobError, HTTPError) as erro:
            raise OSError("o Vercel Blob não respondeu à consulta") from erro
        return True

    def remover(self, chave: str) -> None:
        ImagemProduto.armazenada(chave)
        try:
            sync.delete_blob(chave)
        except errors.BlobNotFoundError:
            return
        except (errors.BlobError, HTTPError) as erro:
            raise OSError("o Vercel Blob não respondeu à remoção") from erro

    def url_publica(self, chave: str) -> str:
        return f"{self._base}/{chave}"
