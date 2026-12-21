"""API da fundação: saúde (F18), dados da loja (RN-35), erros, cabeçalhos e require_admin."""

from fastapi import FastAPI

from dogmania.adapters.inbound.http.app import criar_app
from dogmania.bootstrap import montar_container_em_memoria
from dogmania.config.configuracoes import Configuracoes
from tests.contract.conftest import Ambiente

COOKIE = "dogmania_sessao"
# Rotas /api/admin que, por definição, funcionam sem sessão (entrar e recuperar a senha).
ADMIN_SEM_SESSAO = {
    ("post", "/api/admin/sessao"),
    ("post", "/api/admin/senha/recuperacao"),
    ("post", "/api/admin/senha/redefinicao"),
}


class TestSaude:
    def test_live_responde_sem_consultar_banco(self, ambiente: Ambiente) -> None:
        ambiente.banco.indisponivel = True
        resposta = ambiente.cliente.get("/health/live")
        assert resposta.status_code == 200
        assert resposta.json() == {"status": "ok"}

    def test_ready_pronto(self, ambiente: Ambiente) -> None:
        resposta = ambiente.cliente.get("/health/ready")
        assert resposta.status_code == 200
        assert resposta.json() == {"status": "pronto"}

    def test_ready_indisponivel_sem_detalhes(self, ambiente: Ambiente) -> None:
        ambiente.banco.indisponivel = True
        resposta = ambiente.cliente.get("/health/ready")
        assert resposta.status_code == 503
        assert resposta.json() == {"status": "indisponivel"}

    def test_ready_sem_categorias_nao_esta_pronto(self, ambiente: Ambiente) -> None:
        ambiente.banco.categorias.clear()
        assert ambiente.cliente.get("/health/ready").status_code == 503


def test_dados_da_loja(ambiente: Ambiente) -> None:
    corpo = ambiente.cliente.get("/api/loja").json()
    assert corpo["whatsapp"] == "554499865542"
    assert corpo["link_whatsapp"] == "https://wa.me/554499865542"
    assert corpo["cep"] == "87014-200"
    assert corpo["telefones"] == ["(44) 3225-0871", "(44) 3031-7871"]
    assert corpo["horarios"] == [
        {"dia": "Segunda a sexta", "abre": "08:30", "fecha": "19:00"},
        {"dia": "Sábado", "abre": "08:30", "fecha": "13:00"},
    ]
    assert corpo["observacao_horarios"] == "Domingo: fechado."


class TestCabecalhosDeSeguranca:
    def test_api_publica(self, ambiente: Ambiente) -> None:
        cabecalhos = ambiente.cliente.get("/api/loja").headers
        assert cabecalhos["x-content-type-options"] == "nosniff"
        assert cabecalhos["x-frame-options"] == "DENY"
        assert cabecalhos["referrer-policy"] == "no-referrer"
        assert "default-src 'none'" in cabecalhos["content-security-policy"]
        assert cabecalhos["x-request-id"]

    def test_admin_nao_fica_em_cache(self, ambiente: Ambiente) -> None:
        resposta = ambiente.cliente.get("/api/admin/produtos")
        assert resposta.headers["cache-control"] == "no-store"


class TestRequireAdmin:
    def test_sem_sessao_recusa_com_401(self, ambiente: Ambiente) -> None:
        resposta = ambiente.cliente.get("/api/admin/produtos")
        assert resposta.status_code == 401
        assert resposta.json()["codigo"] == "nao_autenticado"

    def test_token_desconhecido_recusa(self, ambiente: Ambiente) -> None:
        ambiente.cliente.cookies.set(COOKIE, "inventado")
        assert ambiente.cliente.get("/api/admin/produtos").status_code == 401

    def test_sessao_valida_chega_na_rota(self, ambiente: Ambiente) -> None:
        ambiente.cliente.cookies.set(COOKIE, ambiente.token)
        # Rota de lote futuro (2C): passa pela sessão e responde 501.
        resposta = ambiente.cliente.get("/api/admin/auditoria")
        assert resposta.status_code == 501
        assert resposta.json()["codigo"] == "nao_implementado"

    def test_escrita_exige_csrf(self, ambiente: Ambiente) -> None:
        ambiente.cliente.cookies.set(COOKIE, ambiente.token)
        corpo = {"nome": "Répteis"}
        sem = ambiente.cliente.post("/api/admin/categorias", json=corpo)
        assert sem.status_code == 403
        errado = ambiente.cliente.post(
            "/api/admin/categorias", json=corpo, headers={"X-CSRF-Token": "outro"}
        )
        assert errado.status_code == 403
        certo = ambiente.cliente.post(
            "/api/admin/categorias", json=corpo, headers={"X-CSRF-Token": ambiente.csrf}
        )
        assert certo.status_code == 201  # Lote 1C implementou a rota

    def test_toda_rota_admin_recusa_sem_sessao(self, ambiente: Ambiente) -> None:
        """RN-39 / anti-IDOR: nenhuma rota /api/admin escapa do require_admin."""
        app = ambiente.cliente.app
        assert isinstance(app, FastAPI)
        exemplo = "00000000-0000-4000-8000-000000000000"
        conferidas = 0
        for caminho, metodos in app.openapi()["paths"].items():
            if not caminho.startswith("/api/admin"):
                continue
            url = caminho.replace("{produto_id}", exemplo).replace("{categoria_id}", exemplo)
            url = url.replace("{subcategoria_id}", exemplo)
            for metodo in metodos:
                if (metodo, caminho) in ADMIN_SEM_SESSAO:
                    continue
                resposta = ambiente.cliente.request(metodo.upper(), url)
                assert resposta.status_code == 401, f"{metodo.upper()} {caminho}"
                conferidas += 1
        assert conferidas >= 15


class TestErros:
    def test_validacao_no_formato_padrao(self, ambiente: Ambiente) -> None:
        resposta = ambiente.cliente.get("/api/produtos", params={"pagina": 0})
        assert resposta.status_code == 422
        corpo = resposta.json()
        assert corpo["codigo"] == "dados_invalidos"
        assert corpo["campos"][0]["campo"] == "pagina"

    def test_rota_inexistente(self, ambiente: Ambiente) -> None:
        resposta = ambiente.cliente.get("/api/nao-existe")
        assert resposta.status_code == 404
        assert resposta.json()["codigo"] == "nao_encontrado"

    def test_erro_inesperado_nao_vaza_detalhes(self, ambiente: Ambiente) -> None:
        ambiente.banco.indisponivel = True
        app = ambiente.cliente.app
        assert isinstance(app, FastAPI)

        @app.get("/api/teste-falha")
        def _falha() -> None:
            raise RuntimeError("senha=segredo stack interna")

        resposta = ambiente.cliente.get("/api/teste-falha")
        assert resposta.status_code == 500
        assert "segredo" not in resposta.text
        assert resposta.json()["codigo"] == "erro_interno"


class TestAmbientes:
    def test_documentacao_interativa_desligada_em_producao(self) -> None:
        config = Configuracoes(
            ambiente="producao",
            database_url="postgresql+psycopg://x@y/z",
            url_site="https://loja.example",
        )
        app = criar_app(montar_container_em_memoria(config))
        assert app.openapi_url is None and app.docs_url is None

    def test_token_de_desenvolvimento_ignorado_em_producao(self) -> None:
        from fastapi.testclient import TestClient

        config = Configuracoes(
            ambiente="producao",
            database_url="postgresql+psycopg://x@y/z",
            url_site="https://loja.example",
            token_admin_desenvolvimento="segredo-dev-123456",
        )
        cliente = TestClient(criar_app(montar_container_em_memoria(config)))
        cliente.cookies.set(COOKIE, "segredo-dev-123456")
        assert cliente.get("/api/admin/produtos").status_code == 401

    def test_token_de_desenvolvimento_vale_fora_de_producao(self) -> None:
        from fastapi.testclient import TestClient

        config = Configuracoes(
            ambiente="desenvolvimento", token_admin_desenvolvimento="segredo-dev-123456"
        )
        cliente = TestClient(criar_app(montar_container_em_memoria(config)))
        cliente.cookies.set(COOKIE, "segredo-dev-123456")
        assert cliente.get("/api/admin/produtos").status_code == 200
