"""Sonda HTTP do site (F15 · RNF-22): página inicial, catálogo, produto e painel."""

from __future__ import annotations

import json
import socket
import threading
import time
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import ClassVar

import pytest

from dogmania.adapters.outbound.sonda_site import SondaSiteHttp

INESPERADO = "O catálogo respondeu algo inesperado."
PRODUTO = "11111111-1111-4111-8111-111111111111"


class Site(BaseHTTPRequestHandler):
    respostas: ClassVar[dict[str, tuple[int, str, str]]] = {}
    pedidos: ClassVar[list[str]] = []

    def do_GET(self) -> None:
        Site.pedidos.append(self.path)
        status, tipo, corpo = Site.respostas.get(self.path.split("?")[0], (404, "text/plain", ""))
        self.send_response(status)
        self.send_header("Content-Type", tipo)
        if status == 302:
            self.send_header("Location", "/outro")
        self.end_headers()
        self.wfile.write(corpo.encode())

    def log_message(self, *_: object) -> None:
        pass


def respostas_ok(itens: list[dict[str, str]] | None = None) -> dict[str, tuple[int, str, str]]:
    html = (200, "text/html; charset=utf-8", "<!doctype html><title>Dogmania</title>")
    return {
        "/": html,
        "/dogmania-painel": html,
        "/api/produtos": (200, "application/json", json.dumps({"itens": itens or []})),
        f"/api/produtos/{PRODUTO}": (200, "application/json", "{}"),
    }


@pytest.fixture
def url() -> Iterator[str]:
    servidor = ThreadingHTTPServer(("127.0.0.1", 0), Site)
    Site.pedidos = []
    linha = threading.Thread(target=servidor.serve_forever, daemon=True)
    linha.start()
    yield f"http://127.0.0.1:{servidor.server_address[1]}"
    servidor.shutdown()
    servidor.server_close()


def test_tudo_respondendo(url: str) -> None:
    Site.respostas = respostas_ok([{"id": PRODUTO}])
    resultado = SondaSiteHttp(url).verificar()
    assert resultado.ok, resultado.detalhe
    caminhos = [p.split("?")[0] for p in Site.pedidos]
    assert caminhos == ["/", "/api/produtos", f"/api/produtos/{PRODUTO}", "/dogmania-painel"]


def test_catalogo_vazio_pula_o_produto(url: str) -> None:
    Site.respostas = respostas_ok([])
    assert SondaSiteHttp(url).verificar().ok
    assert f"/api/produtos/{PRODUTO}" not in Site.pedidos


@pytest.mark.parametrize(
    ("caminho", "resposta", "esperado"),
    [
        ("/", (502, "text/plain", "502"), "A página inicial respondeu 502."),
        ("/api/produtos", (503, "application/json", "{}"), "O catálogo respondeu 503."),
        ("/", (200, "application/json", "{}"), "A página inicial respondeu algo inesperado."),
        ("/", (302, "text/html", ""), "A página inicial respondeu 302."),
        ("/api/produtos", (200, "application/json", "{}"), INESPERADO),
        ("/api/produtos", (200, "application/json", "[]"), INESPERADO),
        ("/api/produtos", (200, "application/json", '{"itens": [{}]}'), INESPERADO),
        ("/api/produtos", (200, "application/json", '{"itens": [{"id": "../x"}]}'), INESPERADO),
        ("/api/produtos", (200, "text/html", "<html>"), "O catálogo respondeu algo inesperado."),
        (f"/api/produtos/{PRODUTO}", (500, "text/plain", ""), "O produto respondeu 500."),
        ("/dogmania-painel", (404, "text/plain", ""), "O painel respondeu 404."),
    ],
)
def test_primeira_falha_vira_detalhe_sem_endereco(
    url: str, caminho: str, resposta: tuple[int, str, str], esperado: str
) -> None:
    Site.respostas = {**respostas_ok([{"id": PRODUTO}]), caminho: resposta}
    resultado = SondaSiteHttp(url).verificar()
    assert (resultado.ok, resultado.detalhe) == (False, esperado)
    assert "127.0.0.1" not in resultado.detalhe


def test_sem_resposta() -> None:
    with socket.create_server(("127.0.0.1", 0)) as reservada:
        porta = reservada.getsockname()[1]
    resultado = SondaSiteHttp(f"http://127.0.0.1:{porta}", tempo_limite=0.5).verificar()
    assert (resultado.ok, resultado.detalhe) == (False, "A página inicial não respondeu.")


def test_so_http_ou_https() -> None:
    with pytest.raises(ValueError, match="http"):
        SondaSiteHttp("file:///etc/passwd")


@pytest.mark.parametrize(
    ("resposta", "pingos"),
    [
        (b"", 0),  # aceita a conexão e nunca responde
        (b"lixo que nao e HTTP\r\n\r\n", 0),
        (b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 999\r\n\r\n", 40),
    ],
)
def test_resposta_travada_invalida_ou_a_conta_gotas(resposta: bytes, pingos: int) -> None:
    parar = threading.Event()

    def servir(servidor: socket.socket) -> None:
        conexao, _ = servidor.accept()
        with conexao:
            conexao.recv(4096)
            conexao.sendall(resposta)
            for _ in range(pingos):
                if parar.wait(0.1):
                    return
                try:
                    conexao.sendall(b"x")
                except OSError:
                    return
            parar.wait(3)

    with socket.create_server(("127.0.0.1", 0)) as servidor:
        linha = threading.Thread(target=servir, args=(servidor,), daemon=True)
        linha.start()
        inicio = time.monotonic()
        url = f"http://127.0.0.1:{servidor.getsockname()[1]}"
        resultado = SondaSiteHttp(url, tempo_limite=0.4).verificar()
        duracao = time.monotonic() - inicio
        parar.set()
        linha.join(5)
    assert (resultado.ok, resultado.detalhe) == (False, "A página inicial não respondeu.")
    assert duracao < 2
