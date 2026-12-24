"""F09, F10 e F13 — rotas de produto e imagem do painel (caixa preta · Lote 2B · ADR-008)."""

from __future__ import annotations

from datetime import timedelta
from io import BytesIO
from typing import Any, ClassVar
from uuid import uuid4

import pytest
from PIL import Image

from dogmania.application.ports.outbound.acesso import JanelaLimite
from dogmania.domain.taxonomia_inicial import id_categoria_inicial, id_subcategoria_inicial
from dogmania.domain.valores import ImagemProduto
from tests.contract.conftest import Ambiente
from tests.fabricas import produto

CAES = id_categoria_inicial("Cães")
GATOS = id_categoria_inicial("Gatos")
PRODUTOS = "/api/admin/produtos"
IMAGENS = "/api/admin/imagens"
CORPO: dict[str, Any] = {
    "nome": "Ração Premium",
    "descricao": "Saco de 15 kg.",
    "preco": "199.90",
    "categoria_id": str(CAES),
    "subcategoria_id": str(id_subcategoria_inicial("Cães", "Ração")),
    "selo": "Oferta",
    "imagem": {"tipo": "url", "url": "https://cdn.exemplo.com/racao.jpg"},
}


@pytest.fixture
def admin(ambiente: Ambiente) -> Ambiente:
    ambiente.cliente.cookies.set("dogmania_sessao", ambiente.token)
    ambiente.cliente.headers["X-CSRF-Token"] = ambiente.csrf
    return ambiente


def cadastrar(amb: Ambiente, chave: object = None, **mudancas: object) -> Any:
    return amb.cliente.post(
        PRODUTOS,
        json={**CORPO, **mudancas},
        headers={"Idempotency-Key": str(chave or uuid4())},
    )


def png() -> bytes:
    saida = BytesIO()
    Image.new("RGB", (10, 10), "red").save(saida, "PNG")
    return saida.getvalue()


def campos(resposta: Any) -> dict[str, str]:
    assert resposta.status_code == 422, resposta.text
    return {c["campo"]: c["mensagem"] for c in resposta.json()["campos"]}


class TestAcesso:
    @pytest.mark.parametrize(
        ("metodo", "caminho"),
        [("get", f"{PRODUTOS}/{uuid4()}"), ("put", f"{PRODUTOS}/{uuid4()}"), ("post", PRODUTOS)],
        ids=["consulta", "edicao", "cadastro"],
    )
    def test_sem_sessao(self, ambiente: Ambiente, metodo: str, caminho: str) -> None:
        corpo = {} if metodo == "get" else {"json": CORPO}
        assert getattr(ambiente.cliente, metodo)(caminho, **corpo).status_code == 401

    def test_escrita_sem_csrf_nao_grava(self, admin: Ambiente) -> None:
        del admin.cliente.headers["X-CSRF-Token"]
        assert cadastrar(admin).status_code == 403
        assert admin.cliente.put(f"{PRODUTOS}/{uuid4()}", json=CORPO).status_code == 403
        envio = admin.cliente.post(IMAGENS, files={"arquivo": ("a.png", png())})
        assert envio.status_code == 403
        assert not admin.banco.produtos


class TestCadastroEEdicao:
    def test_cadastra_consulta_e_aparece_no_site(self, admin: Ambiente) -> None:
        resposta = cadastrar(admin)
        assert resposta.status_code == 201, resposta.text
        corpo = resposta.json()
        assert corpo["disponibilidade"] == "a_venda"
        assert corpo["imagem"] == CORPO["imagem"]
        assert corpo["categoria"]["nome"] == "Cães"
        assert admin.cliente.get(f"{PRODUTOS}/{corpo['id']}").json() == corpo
        assert admin.cliente.get(f"/api/produtos/{corpo['id']}").json()["preco"] == "199.90"

    def test_mesma_chave_um_produto(self, admin: Ambiente) -> None:
        chave = uuid4()
        a, b = cadastrar(admin, chave), cadastrar(admin, chave)
        assert (a.status_code, b.status_code) == (201, 201)
        assert a.json() == b.json()
        assert len(admin.banco.produtos) == 1

    def test_chave_continua_livre_depois_de_422(self, admin: Ambiente) -> None:
        chave = uuid4()
        assert cadastrar(admin, chave, preco="0").status_code == 422
        assert cadastrar(admin, chave).status_code == 201

    def test_edita(self, admin: Ambiente) -> None:
        item = cadastrar(admin).json()["id"]
        resposta = admin.cliente.put(f"{PRODUTOS}/{item}", json={**CORPO, "preco": "149.90"})
        assert resposta.status_code == 200
        assert resposta.json()["preco"] == "149.90"

    def test_put_substitui_o_produto_inteiro(self, admin: Ambiente) -> None:
        """RF-ADM-07: todos os campos mudam de uma vez; o GET devolve o que foi gravado."""
        item = cadastrar(admin).json()["id"]
        novo = {
            "nome": "Areia Sanitária",
            "descricao": "Pacote de 4 kg.",
            "preco": "29.90",
            "categoria_id": str(GATOS),
            "subcategoria_id": None,
            "selo": None,
            "imagem": {"tipo": "url", "url": "https://cdn.exemplo.com/areia.jpg"},
            "disponibilidade": "sem_estoque",
        }
        resposta = admin.cliente.put(f"{PRODUTOS}/{item}", json=novo)
        assert resposta.status_code == 200, resposta.text
        gravado = admin.cliente.get(f"{PRODUTOS}/{item}").json()
        assert gravado == resposta.json()
        assert (gravado["nome"], gravado["descricao"], gravado["preco"]) == (
            "Areia Sanitária",
            "Pacote de 4 kg.",
            "29.90",
        )
        assert gravado["categoria"]["id"] == str(GATOS) and gravado["subcategoria"] is None
        assert (gravado["selo"], gravado["imagem"]) == (None, novo["imagem"])
        assert gravado["disponibilidade"] == "sem_estoque"

    def test_cadastra_ja_sem_estoque(self, admin: Ambiente) -> None:
        """RF-ADM-06: o produto nasce fora do site."""
        resposta = cadastrar(admin, disponibilidade="sem_estoque")
        assert resposta.status_code == 201, resposta.text
        assert resposta.json()["disponibilidade"] == "sem_estoque"
        assert admin.cliente.get(f"/api/produtos/{resposta.json()['id']}").status_code == 404
        assert resposta.json()["id"] not in admin.cliente.get("/api/produtos").text

    def test_inexistente(self, admin: Ambiente) -> None:
        assert admin.cliente.get(f"{PRODUTOS}/{uuid4()}").status_code == 404
        assert admin.cliente.put(f"{PRODUTOS}/{uuid4()}", json=CORPO).status_code == 404

    def test_banco_fora_nao_parece_sucesso(self, admin: Ambiente) -> None:
        admin.banco.falhar_proximo_commit = True
        assert cadastrar(admin).status_code == 503
        assert not admin.banco.produtos and not admin.banco.auditoria


class TestMensagens422:
    def test_campos_ausentes_e_de_tipo_errado_em_portugues(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post(
            PRODUTOS,
            json={
                "nome": 5,
                "descricao": "a" * 5001,
                "preco": "1,99",
                "categoria_id": "x",
                "disponibilidade": "talvez",
                "extra": 1,
            },
        )
        assert campos(resposta) == {
            "nome": "precisa ser um texto.",
            "descricao": "pode ter no máximo 5000 caracteres.",
            "preco": "informe o preço em reais, com até duas casas decimais.",
            "categoria_id": "identificador inválido.",
            "disponibilidade": "opção inválida.",
            "imagem": "é obrigatório.",
            "extra": "campo não reconhecido.",
            "Idempotency-Key": "é obrigatório.",
        }

    def test_regras_do_dominio_por_campo(self, admin: Ambiente) -> None:
        imagem = {"tipo": "url", "url": "http://a.com/a.png"}
        resposta = cadastrar(admin, nome=" ", preco="0.00", imagem=imagem)
        assert set(campos(resposta)) == {"nome", "preco", "imagem"}

    @pytest.mark.parametrize("conteudo", ["{", "[]", ""])
    def test_corpo_quebrado(self, admin: Ambiente, conteudo: str) -> None:
        resposta = admin.cliente.put(
            f"{PRODUTOS}/{uuid4()}",
            content=conteudo,
            headers={"Content-Type": "application/json"},
        )
        textos = " ".join(campos(resposta).values())
        assert textos
        assert not any(ingles in textos for ingles in ("Input", "Field", "JSON decode"))

    @pytest.mark.parametrize("imagem", [{"tipo": "outro"}, {}, "texto", {"tipo": "url"}])
    def test_formato_da_imagem(self, admin: Ambiente, imagem: object) -> None:
        mensagens = campos(cadastrar(admin, imagem=imagem))
        assert all(c.startswith("imagem") for c in mensagens)
        assert not any("Input" in m or "tag" in m or "Field" in m for m in mensagens.values())


class TestImagens:
    def test_envia_e_usa_no_produto(self, admin: Ambiente) -> None:
        envio = admin.cliente.post(IMAGENS, files={"arquivo": ("foto.txt", png(), "text/plain")})
        assert envio.status_code == 201, envio.text
        corpo = envio.json()
        assert corpo["url"] == f"/imagens/{corpo['chave']}"
        criado = cadastrar(admin, imagem={"tipo": "arquivo", "chave": corpo["chave"]})
        assert criado.status_code == 201
        assert criado.json()["imagem_url"] == corpo["url"]

    @pytest.mark.parametrize("conteudo", [b"", b"<script>alert(1)</script>"])
    def test_recusa_pelo_conteudo(self, admin: Ambiente, conteudo: bytes) -> None:
        resposta = admin.cliente.post(
            IMAGENS, files={"arquivo": ("foto.png", conteudo, "image/png")}
        )
        assert list(campos(resposta)) == ["arquivo"]

    def test_acima_de_5_mb(self, admin: Ambiente) -> None:
        resposta = admin.cliente.post(
            IMAGENS, files={"arquivo": ("foto.png", png() + b"0" * 5 * 1024 * 1024)}
        )
        assert resposta.status_code == 413
        assert resposta.json()["codigo"] == "arquivo_grande"

    def test_sem_arquivo(self, admin: Ambiente) -> None:
        assert campos(admin.cliente.post(IMAGENS)) == {"arquivo": "é obrigatório."}

    def test_limite_responde_429_com_espera(self, admin: Ambiente) -> None:
        for _ in range(60):
            admin.cliente.post(IMAGENS, files={"arquivo": ("a.png", b"x")})
        resposta = admin.cliente.post(IMAGENS, files={"arquivo": ("a.png", png())})
        assert resposta.status_code == 429
        assert int(resposta.headers["retry-after"]) > 0


def test_teto_do_mes_diz_quando_libera(admin: Ambiente, monkeypatch: pytest.MonkeyPatch) -> None:
    """ADR-013 2.5: "aguarde alguns minutos" enganaria quem precisa esperar dias."""
    monkeypatch.setattr(
        "dogmania.application.use_cases.produtos.LIMITE_ENVIOS_LOJA",
        JanelaLimite(1, timedelta(days=31)),
    )
    assert admin.cliente.post(IMAGENS, files={"arquivo": ("a.png", png())}).status_code == 201
    resposta = admin.cliente.post(IMAGENS, files={"arquivo": ("a.png", png())})
    assert resposta.status_code == 429
    assert resposta.json()["codigo"] == "muitas_tentativas"
    assert resposta.json()["mensagem"] == "Limite de fotos do mês atingido. Libera em 31 dias."
    assert resposta.headers["retry-after"] == str(31 * 24 * 3600)


def test_imagem_invalida_no_banco_nao_derruba_o_site(admin: Ambiente) -> None:
    """ADR-008 2.1: antes, um só registro assim respondia 503 para o catálogo inteiro."""
    caes = admin.banco.categorias[CAES]
    ruim = produto(caes, nome="Produto Antigo")
    ruim.imagem = ImagemProduto.guardada("javascript:alert(1)", None)
    admin.banco.semear_produtos(ruim, produto(caes, nome="Produto Bom"))
    for caminho in ("/api/destaques", "/api/produtos"):
        resposta = admin.cliente.get(caminho)
        assert resposta.status_code == 200
        dados = resposta.json()
        itens = dados if isinstance(dados, list) else dados["itens"]
        assert {i["nome"]: bool(i["imagem_url"]) for i in itens} == {
            "Produto Antigo": False,
            "Produto Bom": True,
        }
        assert "javascript" not in resposta.text


class TestVariasFotos:
    """RN-14 e ADR-013: a principal e até cinco extras."""

    EXTRAS: ClassVar[list[dict[str, str]]] = [
        {"tipo": "url", "url": f"https://cdn.exemplo.com/{n}.jpg"} for n in range(2, 7)
    ]

    def test_grava_e_mostra_so_na_pagina_do_produto(self, admin: Ambiente) -> None:
        corpo = cadastrar(admin, imagens_extras=self.EXTRAS).json()
        enderecos = [e["url"] for e in self.EXTRAS]
        assert corpo["imagens_extras"] == self.EXTRAS
        assert corpo["fotos_extras"] == enderecos
        assert admin.cliente.get(f"/api/produtos/{corpo['id']}").json()["fotos_extras"] == enderecos
        [resumo] = admin.cliente.get("/api/produtos").json()["itens"]
        assert "fotos_extras" not in resumo

    def test_put_substitui_a_lista(self, admin: Ambiente) -> None:
        item = cadastrar(admin, imagens_extras=self.EXTRAS).json()["id"]
        corpo = {**CORPO, "imagens_extras": self.EXTRAS[2:3]}
        resposta = admin.cliente.put(f"{PRODUTOS}/{item}", json=corpo)
        assert resposta.json()["imagens_extras"] == self.EXTRAS[2:3]
        resposta = admin.cliente.put(f"{PRODUTOS}/{item}", json={**CORPO, "imagens_extras": []})
        assert resposta.json()["imagens_extras"] == []

    def test_aba_antiga_do_painel_nao_apaga_as_extras(self, admin: Ambiente) -> None:
        """Uma aba aberta antes da publicação envia o PUT sem o campo novo."""
        item = cadastrar(admin, imagens_extras=self.EXTRAS).json()["id"]
        resposta = admin.cliente.put(f"{PRODUTOS}/{item}", json={**CORPO, "preco": "10.00"})
        assert resposta.json()["imagens_extras"] == self.EXTRAS

    def test_mais_de_seis(self, admin: Ambiente) -> None:
        demais = [*self.EXTRAS, {"tipo": "url", "url": "https://cdn.exemplo.com/7.jpg"}]
        assert set(campos(cadastrar(admin, imagens_extras=demais))) == {"imagens_extras"}

    def test_extra_invalida_guardada_nao_vai_ao_visitante(self, admin: Ambiente) -> None:
        item = produto(admin.banco.categorias[CAES])
        item.imagens_extras = (
            ImagemProduto.guardada("javascript:alert(1)", None),
            ImagemProduto.por_url("https://cdn.exemplo.com/2.jpg"),
        )
        admin.banco.semear_produtos(item)
        publico = admin.cliente.get(f"/api/produtos/{item.id}")
        assert publico.json()["fotos_extras"] == ["https://cdn.exemplo.com/2.jpg"]
        painel = admin.cliente.get(f"{PRODUTOS}/{item.id}").json()
        assert painel["fotos_extras"] == ["", "https://cdn.exemplo.com/2.jpg"]
        assert len(painel["imagens_extras"]) == 2
