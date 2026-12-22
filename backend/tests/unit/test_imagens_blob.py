"""Vercel Blob (ADR-012), com um servidor local no lugar do serviço: exercita o SDK de verdade."""

from __future__ import annotations

import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import ClassVar
from urllib.parse import parse_qs, urlparse

import pytest

from dogmania.adapters.outbound.imagens_blob import ArmazenamentoImagemVercelBlob
from dogmania.application.ports.outbound.servicos import FormatoImagem
from dogmania.config.configuracoes import Configuracoes

BASE = "https://loja1.public.blob.vercel-storage.com"
INEXISTENTE = f"produtos/{'0' * 32}.webp"


class _Blob(BaseHTTPRequestHandler):
    guardados: ClassVar[dict[str, bytes]] = {}
    cabecalhos: ClassVar[dict[str, str]] = {}
    fora_do_ar: ClassVar[bool] = False

    def _responder(self, codigo: int, corpo: dict[str, object]) -> None:
        dados = json.dumps(corpo).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def _corpo(self) -> bytes:
        return self.rfile.read(int(self.headers.get("Content-Length", 0)))

    def _recusado(self) -> bool:
        if _Blob.fora_do_ar:
            self._responder(400, {"error": {"code": "store_suspended", "message": "x"}})
        return _Blob.fora_do_ar

    @staticmethod
    def _dados(chave: str) -> dict[str, object]:
        return {
            "url": f"{BASE}/{chave}",
            "downloadUrl": f"{BASE}/{chave}?download=1",
            "pathname": chave,
            "contentType": "image/webp",
            "contentDisposition": "inline",
            "cacheControl": "public, max-age=31536000",
            "size": 1,
            "etag": '"e"',
            "uploadedAt": "2026-12-22T12:00:00.000Z",
        }

    def do_PUT(self) -> None:
        corpo = self._corpo()
        if self._recusado():
            return
        chave = parse_qs(urlparse(self.path).query)["pathname"][0]
        _Blob.guardados[chave] = corpo
        _Blob.cabecalhos = {k.lower(): v for k, v in self.headers.items()}
        self._responder(200, self._dados(chave))

    def do_GET(self) -> None:
        if self._recusado():
            return
        chave = parse_qs(urlparse(self.path).query)["url"][0].removeprefix(f"{BASE}/")
        if chave in _Blob.guardados:
            self._responder(200, self._dados(chave))
        else:
            self._responder(404, {"error": {"code": "not_found", "message": "x"}})

    def do_POST(self) -> None:
        for url in json.loads(self._corpo())["urls"]:
            _Blob.guardados.pop(url.removeprefix(f"{BASE}/"), None)
        self._responder(200, {})

    def log_message(self, format: str, *args: object) -> None:
        """Sem ruído no resultado dos testes."""


@pytest.fixture(scope="module")
def servico() -> Iterator[None]:
    """Um servidor só: o SDK guarda o endereço na primeira chamada."""
    servidor = HTTPServer(("127.0.0.1", 0), _Blob)
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    with pytest.MonkeyPatch.context() as ambiente:
        ambiente.setenv("VERCEL_BLOB_API_URL", f"http://127.0.0.1:{servidor.server_port}")
        ambiente.setenv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_loja1_segredo")
        ambiente.setenv("BLOB_STORE_ID", "store_loja1")
        yield
    servidor.shutdown()
    servidor.server_close()


@pytest.fixture
def loja(servico: None) -> ArmazenamentoImagemVercelBlob:
    _Blob.guardados, _Blob.fora_do_ar = {}, False
    return ArmazenamentoImagemVercelBlob("store_loja1")


def test_guarda_consulta_e_remove(loja: ArmazenamentoImagemVercelBlob) -> None:
    chave = loja.salvar(b"webp", FormatoImagem.WEBP)
    assert _Blob.guardados == {chave: b"webp"}
    assert _Blob.cabecalhos["x-vercel-blob-access"] == "public"
    assert _Blob.cabecalhos["x-cache-control-max-age"] == "31536000"
    assert loja.existe(chave)
    assert loja.url_publica(chave) == f"{BASE}/{chave}"
    loja.remover(chave)
    assert not loja.existe(chave)


@pytest.mark.parametrize("chave", [INEXISTENTE, "../segredo", "https://outro.example/a.webp"])
def test_chave_sem_arquivo_ou_malformada(loja: ArmazenamentoImagemVercelBlob, chave: str) -> None:
    assert not loja.existe(chave)


def test_servico_fora_do_ar_nao_vira_arquivo_inexistente(
    loja: ArmazenamentoImagemVercelBlob,
) -> None:
    _Blob.fora_do_ar = True
    with pytest.raises(OSError, match="Vercel Blob"):
        loja.existe(INEXISTENTE)
    with pytest.raises(OSError, match="Vercel Blob"):
        loja.salvar(b"webp", FormatoImagem.WEBP)


class TestLojaNasVariaveisDaVercel:
    """Pelo painel a Vercel cria BLOB_STORE_ID; pela linha de comando, só o token."""

    @pytest.fixture(autouse=True)
    def _sem_variaveis(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.delenv("BLOB_STORE_ID", raising=False)
        monkeypatch.delenv("BLOB_READ_WRITE_TOKEN", raising=False)

    def test_pelo_id(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("BLOB_STORE_ID", "store_loja1")
        assert Configuracoes().loja_blob == "store_loja1"

    def test_pelo_token_sem_mostrar_o_segredo(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv(
            "BLOB_READ_WRITE_TOKEN", "_".join(["vercel", "blob", "rw", "loja2", "segredo"])
        )
        config = Configuracoes()
        assert config.loja_blob == "loja2"
        assert "segredo" not in repr(config)

    @pytest.mark.parametrize("token", ["", "quebrado", "vercel_blob_rw__segredo"])
    def test_sem_loja(self, monkeypatch: pytest.MonkeyPatch, token: str) -> None:
        monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", token)
        assert Configuracoes().loja_blob is None
