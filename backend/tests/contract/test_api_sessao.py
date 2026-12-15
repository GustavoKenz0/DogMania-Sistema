"""F07 — rotas de sessão e senha (caixa preta pela API). Lote 1A."""

from __future__ import annotations

import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from dogmania.adapters.inbound.http.app import criar_app
from dogmania.adapters.outbound.memoria import (
    BancoEmMemoria,
    NotificadorEmailEmMemoria,
    RelogioFixo,
)
from dogmania.bootstrap import Container, montar_container_em_memoria
from dogmania.config.configuracoes import Configuracoes
from dogmania.domain.conta import Papel
from tests.fabricas import AGORA

COOKIE = "dogmania_sessao"
LOJA = "loja@dogmania.com.br"
DONO = "dono@dogmania.com.br"
SENHA_LOJA = "senha-da-loja-123"
SENHA_DONO = "senha-do-dono-123"


@dataclass
class Api:
    cliente: TestClient
    container: Container
    banco: BancoEmMemoria
    relogio: RelogioFixo
    email: NotificadorEmailEmMemoria

    def entrar(self, email: str = LOJA, senha: str = SENHA_LOJA) -> dict[str, str]:
        resposta = self.cliente.post("/api/admin/sessao", json={"email": email, "senha": senha})
        assert resposta.status_code == 200, resposta.text
        corpo: dict[str, str] = resposta.json()
        return corpo


def _montar(config: Configuracoes) -> Iterator[Api]:
    banco = BancoEmMemoria.com_taxonomia_inicial()
    relogio = RelogioFixo(AGORA)
    email = NotificadorEmailEmMemoria()
    container = montar_container_em_memoria(config, banco=banco, relogio=relogio, notificador=email)
    container.gerir_contas.criar(LOJA, Papel.ADMIN, SENHA_LOJA)
    container.gerir_contas.criar(DONO, Papel.SUPER_ADMIN, SENHA_DONO)
    with TestClient(criar_app(container), raise_server_exceptions=False) as cliente:
        yield Api(cliente, container, banco, relogio, email)


@pytest.fixture
def api() -> Iterator[Api]:
    # O TestClient fala HTTP; com cookie Secure o cliente não devolveria o cookie.
    yield from _montar(
        Configuracoes(ambiente="teste", cookie_seguro=False, url_site="https://loja.example")
    )


class TestEntrar:
    def test_sucesso(self, api: Api) -> None:
        resposta = api.cliente.post("/api/admin/sessao", json={"email": LOJA, "senha": SENHA_LOJA})
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert corpo["papel"] == "ADMIN"
        assert corpo["csrf_token"]
        assert corpo["expira_em"].startswith("2026-12-15T14:00:00")
        cookie = resposta.headers["set-cookie"]
        assert cookie.startswith(f"{COOKIE}=")
        assert "httponly" in cookie.lower()
        assert "samesite=strict" in cookie.lower()
        assert "path=/api/admin" in cookie.lower()
        assert corpo["csrf_token"] not in cookie

    def test_cookie_seguro_por_padrao(self) -> None:
        api = next(_montar(Configuracoes(ambiente="teste")))
        resposta = api.cliente.post("/api/admin/sessao", json={"email": LOJA, "senha": SENHA_LOJA})
        assert "secure" in resposta.headers["set-cookie"].lower()

    def test_mesma_resposta_para_todos_os_motivos(self, api: Api) -> None:
        api.container.gerir_contas.definir_ativa(DONO, ativa=False)
        respostas = [
            api.cliente.post("/api/admin/sessao", json={"email": e, "senha": s})
            for e, s in [
                (LOJA, "senha-errada-123"),
                ("ninguem@dogmania.com.br", SENHA_LOJA),
                (DONO, SENHA_DONO),
            ]
        ]
        assert {r.status_code for r in respostas} == {401}
        assert len({r.text for r in respostas}) == 1
        assert respostas[0].json()["codigo"] == "credenciais_invalidas"
        assert all("set-cookie" not in r.headers for r in respostas)

    def test_campos_ausentes(self, api: Api) -> None:
        resposta = api.cliente.post("/api/admin/sessao", json={"email": LOJA})
        assert resposta.status_code == 422
        assert resposta.json()["campos"][0]["campo"] == "senha"

    def test_muitas_tentativas(self, api: Api) -> None:
        for _ in range(10):
            api.entrar()
        resposta = api.cliente.post("/api/admin/sessao", json={"email": LOJA, "senha": SENHA_LOJA})
        assert resposta.status_code == 429
        assert resposta.json()["codigo"] == "muitas_tentativas"
        assert 0 < int(resposta.headers["retry-after"]) <= 300
        api.relogio.avancar(timedelta(minutes=5))
        api.entrar()

    def test_banco_fora_do_ar(self, api: Api) -> None:
        api.banco.indisponivel = True
        resposta = api.cliente.post("/api/admin/sessao", json={"email": LOJA, "senha": SENHA_LOJA})
        assert resposta.status_code == 503
        assert resposta.json()["codigo"] == "servico_indisponivel"


class TestSessaoAtual:
    def test_devolve_csrf_e_expiracao_renovada(self, api: Api) -> None:
        login = api.entrar()
        api.relogio.avancar(timedelta(hours=1))
        resposta = api.cliente.get("/api/admin/sessao")
        assert resposta.status_code == 200
        corpo = resposta.json()
        assert corpo["csrf_token"] == login["csrf_token"]
        assert corpo["conta_id"] == login["conta_id"]
        assert corpo["expira_em"].startswith("2026-12-15T15:00:00")

    def test_expira_apos_2_horas_sem_uso(self, api: Api) -> None:
        api.entrar()
        api.relogio.avancar(timedelta(hours=2))
        resposta = api.cliente.get("/api/admin/sessao")
        assert resposta.status_code == 401
        assert resposta.json()["codigo"] == "nao_autenticado"

    def test_conta_desativada_durante_o_uso(self, api: Api) -> None:
        api.entrar()
        api.container.gerir_contas.definir_ativa(LOJA, ativa=False)
        assert api.cliente.get("/api/admin/sessao").status_code == 401

    def test_banco_fora_do_ar_nao_vira_401(self, api: Api) -> None:
        api.entrar()
        api.banco.indisponivel = True
        resposta = api.cliente.get("/api/admin/sessao")
        assert resposta.status_code == 503
        assert resposta.json()["codigo"] == "servico_indisponivel"

    @pytest.mark.parametrize(("email", "senha"), [(LOJA, SENHA_LOJA), (DONO, SENHA_DONO)])
    def test_os_dois_papeis_chegam_nas_rotas_admin(self, api: Api, email: str, senha: str) -> None:
        """RN-03: mesmas permissões. As rotas de outros lotes respondem 501, não 401/403."""
        login = api.entrar(email, senha)
        assert api.cliente.get("/api/admin/categorias").status_code not in (401, 403)
        resposta = api.cliente.post(
            "/api/admin/categorias",
            json={"nome": "Répteis"},
            headers={"X-CSRF-Token": login["csrf_token"]},
        )
        assert resposta.status_code not in (401, 403)


class TestSair:
    def test_exige_csrf(self, api: Api) -> None:
        api.entrar()
        assert api.cliente.delete("/api/admin/sessao").status_code == 403
        errado = api.cliente.delete("/api/admin/sessao", headers={"X-CSRF-Token": "outro"})
        assert errado.status_code == 403
        assert api.cliente.get("/api/admin/sessao").status_code == 200

    def test_encerra_e_apaga_o_cookie(self, api: Api) -> None:
        login = api.entrar()
        token = api.cliente.cookies.get(COOKIE)
        assert token
        resposta = api.cliente.delete(
            "/api/admin/sessao", headers={"X-CSRF-Token": login["csrf_token"]}
        )
        assert resposta.status_code == 204
        assert 'dogmania_sessao=""' in resposta.headers["set-cookie"]
        api.cliente.cookies.set(COOKIE, token)
        assert api.cliente.get("/api/admin/sessao").status_code == 401


class TestRecuperacao:
    def _token(self, api: Api) -> str:
        achado = re.search(r"#token=([A-Za-z0-9_\-]+)", api.email.enviadas[-1].corpo_texto)
        assert achado is not None
        return achado.group(1)

    @pytest.mark.parametrize("email", [LOJA, "ninguem@dogmania.com.br"])
    def test_resposta_igual_exista_ou_nao(self, api: Api, email: str) -> None:
        resposta = api.cliente.post("/api/admin/senha/recuperacao", json={"email": email})
        assert resposta.status_code == 202
        assert len(api.email.enviadas) == (1 if email == LOJA else 0)

    def test_link_usa_a_url_do_site(self, api: Api) -> None:
        api.cliente.post("/api/admin/senha/recuperacao", json={"email": LOJA})
        corpo = api.email.enviadas[0].corpo_texto
        assert "https://loja.example/dogmania-painel/redefinir-senha#token=" in corpo

    def test_limite(self, api: Api) -> None:
        for _ in range(5):
            api.cliente.post("/api/admin/senha/recuperacao", json={"email": LOJA})
        resposta = api.cliente.post("/api/admin/senha/recuperacao", json={"email": LOJA})
        assert resposta.status_code == 429
        assert "retry-after" in resposta.headers

    def test_redefinir_e_entrar(self, api: Api) -> None:
        api.cliente.post("/api/admin/senha/recuperacao", json={"email": LOJA})
        token = self._token(api)
        resposta = api.cliente.post(
            "/api/admin/senha/redefinicao",
            json={"token": token, "nova_senha": "senha-nova-da-loja"},
        )
        assert resposta.status_code == 204
        api.entrar(LOJA, "senha-nova-da-loja")
        de_novo = api.cliente.post(
            "/api/admin/senha/redefinicao", json={"token": token, "nova_senha": "outra-senha-123"}
        )
        assert de_novo.status_code == 400
        assert de_novo.json()["codigo"] == "link_invalido"

    def test_senha_fraca(self, api: Api) -> None:
        api.cliente.post("/api/admin/senha/recuperacao", json={"email": LOJA})
        resposta = api.cliente.post(
            "/api/admin/senha/redefinicao", json={"token": self._token(api), "nova_senha": "curta"}
        )
        assert resposta.status_code == 422
        assert resposta.json()["campos"][0]["campo"] == "nova_senha"


def test_token_de_desenvolvimento_continua_no_modo_em_memoria() -> None:
    """ADR-003, 2.5: sem banco e fora de produção, o token do Lote 0 ainda abre o painel."""
    config = Configuracoes(ambiente="teste", token_admin_desenvolvimento="t" * 20)
    container = montar_container_em_memoria(config, relogio=RelogioFixo(AGORA))
    with TestClient(criar_app(container), raise_server_exceptions=False) as cliente:
        cliente.cookies.set(COOKIE, "t" * 20)
        resposta = cliente.get("/api/admin/sessao")
        assert resposta.status_code == 200
        assert resposta.json()["papel"] == "SUPER_ADMIN"
