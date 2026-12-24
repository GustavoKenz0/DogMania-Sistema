"""Produtos do painel. Lista, disponibilidade e exclusão (F08, F11, F12 · Lote 2A · ADR-007);
cadastro, edição e imagem (F09, F10, F13 · Lote 2B · ADR-008).

Regras: RN-04 a RN-21, RN-36, RN-38 (auditoria na mesma transação), RN-45 (vale a última
gravação), RNF-14 (limite de envios) e RNF-21 (envio repetido não duplica).
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Collection
from datetime import timedelta
from typing import Any
from uuid import UUID

from dogmania.application.erros import ArquivoGrande, MuitasTentativas, TetoMensalDeFotos
from dogmania.application.ports.inbound.catalogo import Referencia
from dogmania.application.ports.inbound.produtos import (
    TAMANHO_MAXIMO_IMAGEM,
    ConsultaProdutosAdmin,
    ContagemVista,
    EntradaImagem,
    EntradaProduto,
    EnviarImagemPort,
    GerirProdutosPort,
    ImagemGuardada,
    ListarProdutosAdminPort,
    PaginaProdutosVista,
    ProdutoVista,
)
from dogmania.application.ports.outbound.acesso import JanelaLimite, LimitadorTentativasPort
from dogmania.application.ports.outbound.consultas import (
    ConsultaProdutosAdminPort,
    FiltroProdutosAdmin,
)
from dogmania.application.ports.outbound.paginacao import PedidoPagina
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.ports.outbound.servicos import (
    ArmazenamentoImagemPort,
    FormatoImagem,
    ProcessadorImagemPort,
)
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort
from dogmania.application.use_cases.comum import (
    barrar_se_excedeu,
    contar_tentativa,
    endereco_da_imagem,
    infraestrutura,
    termo_de_busca,
)
from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from dogmania.domain.categoria import Categoria
from dogmania.domain.conta import AdminAutenticado
from dogmania.domain.erros import DadosInvalidos, ItemNaoEncontrado, ValorInvalido
from dogmania.domain.produto import (
    FOTOS_EXTRAS_MAX,
    FOTOS_MAX,
    DadosProduto,
    Produto,
    validar_fotos,
)
from dogmania.domain.valores import (
    Descricao,
    Disponibilidade,
    ImagemProduto,
    NomeProduto,
    Preco,
    Selo,
)

log = logging.getLogger(__name__)

UowFactory = Callable[[], UnitOfWorkPort]
UrlImagem = Callable[[str], str]

LIMITE_ENVIOS_IMAGEM = JanelaLimite(limite=60, janela=timedelta(minutes=10))  # ADR-008 2.5
# ADR-013 2.5: a cota grátis é de 2.000 envios por mês, e passar dela tira as fotos do ar.
LIMITE_ENVIOS_LOJA = JanelaLimite(limite=1800, janela=timedelta(days=31))
CHAVE_ENVIOS_LOJA = "imagem:loja"


class _Coletor:
    """Junta os erros de todos os campos, para a tela mostrar cada um no seu lugar."""

    def __init__(self) -> None:
        self.erros: list[ValorInvalido] = []

    def tentar[T](self, montar: Callable[[], T]) -> T | None:
        try:
            return montar()
        except ValorInvalido as erro:
            self.erros.append(erro)
            return None


def _montar_vista(produto: Produto, categoria: Categoria, url_imagem: UrlImagem) -> ProdutoVista:
    sub = categoria.subcategoria(produto.subcategoria_id) if produto.subcategoria_id else None
    return ProdutoVista(
        id=produto.id,
        nome=produto.nome.valor,
        descricao=produto.descricao.valor,
        preco=str(produto.preco),
        categoria=Referencia(categoria.id, categoria.nome.valor),
        subcategoria=Referencia(sub.id, sub.nome.valor) if sub else None,
        subcategoria_legada=produto.subcategoria_legada,
        selo=produto.selo.valor if produto.selo else None,
        imagem=EntradaImagem(url=produto.imagem.url, chave=produto.imagem.chave),
        imagem_url=endereco_da_imagem(produto.imagem, url_imagem),
        disponibilidade=produto.disponibilidade,
        criado_em=produto.criado_em,
        atualizado_em=produto.atualizado_em,
        imagens_extras=tuple(
            EntradaImagem(url=i.url, chave=i.chave) for i in produto.imagens_extras
        ),
        fotos_extras=tuple(endereco_da_imagem(i, url_imagem) for i in produto.imagens_extras),
    )


class ListarProdutosAdmin(ListarProdutosAdminPort):
    """F08: lista do painel. Lê a taxonomia uma vez por página, não uma vez por produto."""

    def __init__(
        self, uow_factory: UowFactory, consulta: ConsultaProdutosAdminPort, url_imagem: UrlImagem
    ) -> None:
        self._uow = uow_factory
        self._consulta = consulta
        self._url_imagem = url_imagem

    def executar(self, consulta: ConsultaProdutosAdmin) -> PaginaProdutosVista:
        with infraestrutura("listar produtos do painel"):
            resultado = self._consulta.listar(
                FiltroProdutosAdmin(
                    termo=termo_de_busca(consulta.termo),
                    disponibilidade=consulta.disponibilidade,
                    promocao=consulta.promocao,
                    pagina=PedidoPagina(consulta.pagina, consulta.tamanho),
                )
            )
            # Taxonomia lida depois dos produtos: uma categoria nova já existe aqui, e a FK
            # impede apagar categoria com produto. Faltar uma só se o produto mudou de categoria
            # e a antiga foi apagada entre as duas leituras: vira 503 e a tela tenta de novo.
            with self._uow() as uow:
                categorias = {c.id: c for c in uow.categorias.listar()}
            itens = []
            for produto in resultado.pagina.itens:
                categoria = categorias.get(produto.categoria_id)
                if categoria is None:
                    raise RuntimeError("categoria do produto sumiu durante a lista do painel")
                itens.append(_montar_vista(produto, categoria, self._url_imagem))
            contagem = resultado.contagem
            return PaginaProdutosVista(
                itens=itens,
                total=resultado.pagina.total,
                pagina=resultado.pagina.pedido.pagina,
                tamanho=resultado.pagina.pedido.tamanho,
                total_paginas=resultado.pagina.total_paginas,
                contagem=ContagemVista(
                    todos=contagem.todos,
                    a_venda=contagem.a_venda,
                    sem_estoque=contagem.sem_estoque,
                    promocao=contagem.promocao,
                ),
            )


class GerirProdutos(GerirProdutosPort):
    def __init__(
        self, uow_factory: UowFactory, imagens: ArmazenamentoImagemPort, relogio: RelogioPort
    ) -> None:
        self._uow = uow_factory
        self._imagens = imagens
        self._relogio = relogio

    # ---------- apoio ----------

    def _imagem(self, entrada: EntradaImagem, atuais: Collection[ImagemProduto]) -> ImagemProduto:
        if entrada.chave is None:
            return ImagemProduto.por_url(entrada.url or "")
        imagem = ImagemProduto.armazenada(entrada.chave)
        # A foto que o produto já tem não é conferida de novo: com o volume fora do ar, as outras
        # edições continuam possíveis (ADR-008 2.8).
        if imagem not in atuais and not self._imagens.existe(entrada.chave):
            raise ValorInvalido("imagem", "o arquivo enviado não existe mais. Envie de novo.")
        return imagem

    def _extras(
        self, entradas: tuple[EntradaImagem, ...], atuais: Collection[ImagemProduto]
    ) -> tuple[ImagemProduto, ...]:
        if len(entradas) > FOTOS_EXTRAS_MAX:  # antes de conferir arquivo por arquivo
            raise ValorInvalido(
                "imagens_extras", f"o produto pode ter no máximo {FOTOS_MAX} fotos."
            )
        extras = []
        for posicao, entrada in enumerate(entradas, start=2):
            try:
                extras.append(self._imagem(entrada, atuais))
            except ValorInvalido as erro:
                raise ValorInvalido("imagens_extras", f"foto {posicao}: {erro.mensagem}") from erro
        return tuple(extras)

    @staticmethod
    def _categoria(uow: UnitOfWorkPort, categoria_id: UUID) -> Categoria:
        categoria = uow.categorias.obter(categoria_id)
        if categoria is None:
            raise ValorInvalido("categoria_id", "não existe mais. Escolha outra.")
        return categoria

    def _dados(
        self,
        uow: UnitOfWorkPort,
        entrada: EntradaProduto,
        atual: Produto | None = None,
    ) -> DadosProduto:
        extras_atuais = atual.imagens_extras if atual else ()
        fotos_atuais = (atual.imagem, *extras_atuais) if atual else ()
        coletor = _Coletor()
        nome = coletor.tentar(lambda: NomeProduto(entrada.nome))
        descricao = coletor.tentar(lambda: Descricao(entrada.descricao))
        preco = coletor.tentar(lambda: Preco(entrada.preco))
        selo = coletor.tentar(lambda: Selo.opcional(entrada.selo))
        imagem = coletor.tentar(lambda: self._imagem(entrada.imagem, fotos_atuais))
        novas = entrada.imagens_extras
        extras = (
            extras_atuais
            if novas is None
            else coletor.tentar(lambda: self._extras(novas, fotos_atuais))
        )
        if imagem is not None and extras is not None:
            coletor.tentar(lambda: validar_fotos(imagem, extras))
        categoria = coletor.tentar(lambda: self._categoria(uow, entrada.categoria_id))
        if categoria is not None:
            coletor.tentar(lambda: categoria.exigir_opcao(entrada.subcategoria_id))
        if (
            coletor.erros
            or nome is None
            or descricao is None
            or preco is None
            or imagem is None
            or extras is None
            or categoria is None
        ):
            raise DadosInvalidos(coletor.erros)
        return DadosProduto(
            nome=nome,
            descricao=descricao,
            preco=preco,
            categoria=categoria,
            subcategoria_id=entrada.subcategoria_id,
            selo=selo,
            imagem=imagem,
            imagens_extras=extras,
        )

    def _vista(self, uow: UnitOfWorkPort, produto: Produto) -> ProdutoVista:
        categoria = uow.categorias.obter(produto.categoria_id)
        if categoria is None:  # a FK impede
            raise RuntimeError("produto sem categoria")
        return _montar_vista(produto, categoria, self._imagens.url_publica)

    @staticmethod
    def _auditar(
        uow: UnitOfWorkPort,
        admin: AdminAutenticado,
        acao: AcaoAuditoria,
        produto: Produto,
        antes: dict[str, Any] | None,
    ) -> None:
        uow.auditoria.registrar(
            RegistroAuditoria.de(
                admin,
                acao,
                TipoItemAuditoria.PRODUTO,
                item_id=produto.id,
                item_nome=produto.nome.valor,
                agora=produto.atualizado_em,
                antes=antes,
                depois=produto.instantaneo(),
            )
        )

    # ---------- casos de uso ----------

    def obter(self, produto_id: UUID) -> ProdutoVista:
        with infraestrutura("consultar produto"), self._uow() as uow:
            produto = uow.produtos.obter(produto_id)
            if produto is None:
                raise ItemNaoEncontrado("produto")
            return self._vista(uow, produto)

    def cadastrar(
        self, admin: AdminAutenticado, chave_idempotencia: UUID, entrada: EntradaProduto
    ) -> ProdutoVista:
        with infraestrutura("cadastrar produto"), self._uow() as uow:
            ja_criado = uow.produtos.obter_por_chave_idempotencia(chave_idempotencia)
            if ja_criado is not None:
                return self._vista(uow, ja_criado)
            produto = Produto.novo(
                self._dados(uow, entrada), self._relogio.agora(), entrada.disponibilidade
            )
            if not uow.produtos.adicionar(produto, chave_idempotencia):
                # Outro envio com a mesma chave confirmou primeiro (ADR-008 2.3).
                ja_criado = uow.produtos.obter_por_chave_idempotencia(chave_idempotencia)
                if ja_criado is None:
                    raise RuntimeError("produto da chave de idempotência sumiu")
                return self._vista(uow, ja_criado)
            self._auditar(uow, admin, AcaoAuditoria.CRIACAO, produto, antes=None)
            vista = self._vista(uow, produto)
            uow.commit()
            return vista

    def editar(
        self, admin: AdminAutenticado, produto_id: UUID, entrada: EntradaProduto
    ) -> ProdutoVista:
        with infraestrutura("editar produto"), self._uow() as uow:
            # Trava antes de ler: o "antes" da auditoria é o estado que esta gravação substitui.
            produto = uow.produtos.obter_para_edicao(produto_id)
            if produto is None:
                raise ItemNaoEncontrado("produto")
            antes = produto.instantaneo()
            dados = self._dados(uow, entrada, atual=produto)
            produto.editar(dados, entrada.disponibilidade, self._relogio.agora())
            uow.produtos.salvar(produto)
            self._auditar(uow, admin, AcaoAuditoria.EDICAO, produto, antes)
            vista = self._vista(uow, produto)
            uow.commit()
            return vista

    def alterar_disponibilidade(
        self, admin: AdminAutenticado, produto_id: UUID, disponibilidade: Disponibilidade
    ) -> ProdutoVista:
        with infraestrutura("alterar disponibilidade"), self._uow() as uow:
            produto = uow.produtos.obter_para_edicao(produto_id)
            if produto is None:
                raise ItemNaoEncontrado("produto")
            if produto.disponibilidade is disponibilidade:
                # US-F11: outra conta já marcou este estado. Nada muda, nada a auditar.
                return self._vista(uow, produto)
            antes = produto.instantaneo()
            produto.alterar_disponibilidade(disponibilidade, self._relogio.agora())
            uow.produtos.salvar(produto)
            self._auditar(uow, admin, AcaoAuditoria.DISPONIBILIDADE, produto, antes)
            vista = self._vista(uow, produto)
            uow.commit()
            return vista

    def excluir(self, admin: AdminAutenticado, produto_id: UUID) -> None:
        with infraestrutura("excluir produto"), self._uow() as uow:
            # A trava faz a segunda exclusão simultânea esperar e então receber 404.
            produto = uow.produtos.obter_para_edicao(produto_id)
            if produto is None:
                raise ItemNaoEncontrado("produto")
            uow.produtos.remover(produto.id)
            uow.auditoria.registrar(
                RegistroAuditoria.de(
                    admin,
                    AcaoAuditoria.EXCLUSAO,
                    TipoItemAuditoria.PRODUTO,
                    item_id=produto.id,
                    item_nome=produto.nome.valor,
                    agora=self._relogio.agora(),
                    antes=produto.instantaneo(),
                )
            )
            uow.commit()
            # O arquivo da foto fica no volume: outro produto pode usar a mesma chave. A limpeza
            # das imagens sem uso é do Lote 3 (ADR-008, seção 4).


class EnviarImagem(EnviarImagemPort):
    def __init__(
        self,
        processador: ProcessadorImagemPort,
        imagens: ArmazenamentoImagemPort,
        limitador: LimitadorTentativasPort,
        relogio: RelogioPort,
    ) -> None:
        self._processador = processador
        self._imagens = imagens
        self._limitador = limitador
        self._relogio = relogio

    def executar(self, admin: AdminAutenticado, conteudo: bytes) -> ImagemGuardada:
        chave_limite = f"imagem:conta:{admin.conta_id}"
        barrar_se_excedeu(self._limitador, chave_limite, LIMITE_ENVIOS_IMAGEM, self._relogio)
        contar_tentativa(self._limitador, chave_limite, LIMITE_ENVIOS_IMAGEM, self._relogio)
        try:
            barrar_se_excedeu(self._limitador, CHAVE_ENVIOS_LOJA, LIMITE_ENVIOS_LOJA, self._relogio)
        except MuitasTentativas as erro:
            log.warning("teto mensal de fotos atingido: conta=%s", admin.conta_id)
            raise TetoMensalDeFotos(erro.espera) from erro
        if len(conteudo) > TAMANHO_MAXIMO_IMAGEM:
            raise ArquivoGrande
        if not conteudo:
            raise ValorInvalido("arquivo", "o arquivo está vazio.")
        with infraestrutura("enviar imagem"):
            webp = self._processador.regravar(conteudo)
        # Conta antes de guardar: um envio que falha no meio também pode gastar a cota.
        contar_tentativa(self._limitador, CHAVE_ENVIOS_LOJA, LIMITE_ENVIOS_LOJA, self._relogio)
        with infraestrutura("enviar imagem"):
            chave = self._imagens.salvar(webp, FormatoImagem.WEBP)
        log.info("imagem guardada: conta=%s chave=%s", admin.conta_id, chave)
        return ImagemGuardada(chave=chave, url=self._imagens.url_publica(chave))
