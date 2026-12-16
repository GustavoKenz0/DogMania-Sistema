"""Categorias e subcategorias: leitura pública e gestão no painel (F03 · Lote 1C).

Regras: RN-09 a RN-12 (nome, exclusão, ligações), RN-38 (auditoria na mesma transação),
RN-45 (vale a última gravação; cada uma com seu registro). Decisões: ADR-005.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from typing import Any
from uuid import UUID

from dogmania.application.erros import ServicoIndisponivel
from dogmania.application.ports.inbound.categorias import (
    CategoriaVista,
    GerirCategoriasPort,
    ListarCategoriasPort,
    SubcategoriaVista,
)
from dogmania.application.ports.outbound.relogio import RelogioPort
from dogmania.application.ports.outbound.unidade_de_trabalho import UnitOfWorkPort
from dogmania.domain.auditoria import AcaoAuditoria, RegistroAuditoria, TipoItemAuditoria
from dogmania.domain.categoria import LIGACOES_MAX, Categoria, Subcategoria, desligar, ligar
from dogmania.domain.classificacao import subcategorias_equivalentes
from dogmania.domain.conta import AdminAutenticado
from dogmania.domain.erros import (
    ErroDeDominio,
    ItemNaoEncontrado,
    RegraVioladaError,
    ValorInvalido,
)
from dogmania.domain.valores import NomeCategoria, NomeSubcategoria

log = logging.getLogger(__name__)

UowFactory = Callable[[], UnitOfWorkPort]
Contador = Callable[[UUID], int]


@contextmanager
def _infraestrutura(operacao: str) -> Iterator[None]:
    """Falha de banco vira ``ServicoIndisponivel`` (503): a tela mostra "indisponível", nunca
    um sucesso nem uma lista vazia. Erros de regra passam como estão."""
    try:
        yield
    except ErroDeDominio:
        raise
    except Exception as erro:
        log.warning("%s: falha de infraestrutura", operacao, exc_info=True)
        raise ServicoIndisponivel from erro


def _quantidade(n: int) -> str:
    return "1 produto vinculado" if n == 1 else f"{n} produtos vinculados"


def _sem_contagem(_: UUID) -> int:
    return 0


class _Taxonomia:
    """Visão de todas as categorias carregadas numa transação (as ligações cruzam categorias)."""

    def __init__(self, categorias: list[Categoria]) -> None:
        self.categorias = categorias
        self._subs = {s.id: (c, s) for c in categorias for s in c.subcategorias}
        self._posicao = {
            s.id: (c.ordem, s.ordem, s.nome.chave) for c in categorias for s in c.subcategorias
        }

    def categoria(self, categoria_id: UUID) -> Categoria:
        encontrada = next((c for c in self.categorias if c.id == categoria_id), None)
        if encontrada is None:
            raise ItemNaoEncontrado("categoria")
        return encontrada

    def subcategoria_de(self, categoria_id: UUID, subcategoria_id: UUID) -> Subcategoria:
        """Anti-IDOR: a subcategoria precisa ser da categoria indicada no caminho."""
        sub = self.categoria(categoria_id).subcategoria(subcategoria_id)
        if sub is None:
            raise ItemNaoEncontrado("subcategoria")
        return sub

    def ordenar(self, ids: set[UUID]) -> list[UUID]:
        return sorted(ids, key=lambda i: self._posicao.get(i, (0, 0, "")))

    def ligadas(self, sub: Subcategoria) -> list[UUID]:
        """Leitura pelo ponto único da RN-12 (``classificacao``), na ordem do menu."""
        return self.ordenar(subcategorias_equivalentes(self.categorias, sub.id) - {sub.id})

    def rotulo(self, subcategoria_id: UUID) -> dict[str, str]:
        categoria, sub = self._subs[subcategoria_id]
        return {"id": str(sub.id), "nome": f"{categoria.nome.valor} › {sub.nome.valor}"}

    def resolver(self, ids: Sequence[UUID], propria: UUID | None = None) -> list[Subcategoria]:
        """Valida o conjunto pedido (ADR-005): sem autoligação, ids existentes, até 50."""
        unicos = list(dict.fromkeys(ids))
        if len(unicos) > LIGACOES_MAX:
            raise ValorInvalido("ligadas_ids", f"escolha no máximo {LIGACOES_MAX} ligações.")
        if propria is not None and propria in unicos:
            raise ValorInvalido("ligadas_ids", "uma subcategoria não pode ser ligada a ela mesma.")
        if any(i not in self._subs for i in unicos):
            raise ValorInvalido(
                "ligadas_ids", "uma das subcategorias escolhidas não existe mais. Recarregue."
            )
        return [self._subs[i][1] for i in unicos]

    def categoria_da_sub(self, subcategoria_id: UUID) -> Categoria:
        return self._subs[subcategoria_id][0]

    def subcategoria_de_qualquer(self, subcategoria_id: UUID) -> Subcategoria:
        return self._subs[subcategoria_id][1]

    def registrar(self, sub: Subcategoria) -> None:
        categoria = self.categoria(sub.categoria_id)
        self._subs[sub.id] = (categoria, sub)
        self._posicao[sub.id] = (categoria.ordem, sub.ordem, sub.nome.chave)

    def vista_sub(self, sub: Subcategoria, contar: Contador = _sem_contagem) -> SubcategoriaVista:
        return SubcategoriaVista(
            id=sub.id,
            nome=sub.nome.valor,
            ligadas_ids=tuple(self.ligadas(sub)),
            quantidade_produtos=contar(sub.id),
        )

    def vista(
        self,
        categoria: Categoria,
        contar_categoria: Contador = _sem_contagem,
        contar_sub: Contador = _sem_contagem,
    ) -> CategoriaVista:
        subs = sorted(categoria.subcategorias, key=lambda s: (s.ordem, s.nome.chave))
        return CategoriaVista(
            id=categoria.id,
            nome=categoria.nome.valor,
            ordem=categoria.ordem,
            subcategorias=tuple(self.vista_sub(s, contar_sub) for s in subs),
            quantidade_produtos=contar_categoria(categoria.id),
        )


class ListarCategorias(ListarCategoriasPort):
    def __init__(self, uow_factory: UowFactory) -> None:
        self._uow = uow_factory

    def executar(self) -> list[CategoriaVista]:
        with _infraestrutura("listar categorias"), self._uow() as uow:
            taxonomia = _Taxonomia(uow.categorias.listar())
        return [taxonomia.vista(c) for c in taxonomia.categorias]


class GerirCategorias(GerirCategoriasPort):
    def __init__(self, uow_factory: UowFactory, relogio: RelogioPort) -> None:
        self._uow = uow_factory
        self._relogio = relogio

    # ---------- apoio ----------

    @contextmanager
    def _transacao(self, operacao: str) -> Iterator[tuple[UnitOfWorkPort, _Taxonomia]]:
        with _infraestrutura(operacao), self._uow() as uow:
            # ADR-005 2.7: serializa as escritas ANTES de ler, para nenhuma gravação partir de
            # dados antigos e desfazer, sem auditoria, o que outra conta acabou de gravar.
            uow.categorias.bloquear_para_escrita()
            yield uow, _Taxonomia(uow.categorias.listar())

    def _auditar(
        self,
        uow: UnitOfWorkPort,
        admin: AdminAutenticado,
        acao: AcaoAuditoria,
        tipo: TipoItemAuditoria,
        item_id: UUID,
        item_nome: str,
        antes: dict[str, Any] | None,
        depois: dict[str, Any] | None,
    ) -> None:
        uow.auditoria.registrar(
            RegistroAuditoria.de(
                admin,
                acao,
                tipo,
                item_id=item_id,
                item_nome=item_nome,
                agora=self._relogio.agora(),
                antes=antes,
                depois=depois,
            )
        )

    def _auditar_ligacao(
        self,
        uow: UnitOfWorkPort,
        admin: AdminAutenticado,
        taxonomia: _Taxonomia,
        sub: Subcategoria,
        outra: UUID,
        *,
        criada: bool,
    ) -> None:
        """ADR-005 2.3: uma ligação criada ou desfeita = um registro de edição."""
        rotulo = {"ligada_a": taxonomia.rotulo(outra)}
        vazio: dict[str, Any] = {"ligada_a": None}
        self._auditar(
            uow,
            admin,
            AcaoAuditoria.EDICAO,
            TipoItemAuditoria.SUBCATEGORIA,
            sub.id,
            sub.nome.valor,
            vazio if criada else rotulo,
            rotulo if criada else vazio,
        )

    def _trocar_ligacoes(
        self,
        uow: UnitOfWorkPort,
        admin: AdminAutenticado,
        taxonomia: _Taxonomia,
        sub: Subcategoria,
        novas: list[Subcategoria],
    ) -> set[UUID]:
        """Aplica o conjunto pedido; devolve as categorias das pontas que mudaram."""
        atuais = set(taxonomia.ligadas(sub))
        pedidas = {n.id for n in novas}
        tocadas: set[UUID] = set()
        for outra_id in taxonomia.ordenar(atuais - pedidas):
            self._auditar_ligacao(uow, admin, taxonomia, sub, outra_id, criada=False)
            desligar(sub, taxonomia.subcategoria_de_qualquer(outra_id))
            tocadas.add(taxonomia.categoria_da_sub(outra_id).id)
        for outra in novas:
            if outra.id not in atuais:
                ligar(sub, outra)
                self._auditar_ligacao(uow, admin, taxonomia, sub, outra.id, criada=True)
                tocadas.add(outra.categoria_id)
        return tocadas

    @staticmethod
    def _salvar(uow: UnitOfWorkPort, taxonomia: _Taxonomia, ids: set[UUID]) -> None:
        for categoria in taxonomia.categorias:
            if categoria.id in ids:
                uow.categorias.salvar(categoria)

    # ---------- leitura ----------

    def listar(self) -> list[CategoriaVista]:
        with _infraestrutura("listar categorias (admin)"), self._uow() as uow:
            taxonomia = _Taxonomia(uow.categorias.listar())
            return [
                taxonomia.vista(
                    c, uow.produtos.contar_por_categoria, uow.produtos.contar_por_subcategoria
                )
                for c in taxonomia.categorias
            ]

    # ---------- categorias ----------

    def criar_categoria(self, admin: AdminAutenticado, nome: str) -> CategoriaVista:
        valido = NomeCategoria(nome)
        with self._transacao("criar categoria") as (uow, taxonomia):
            if uow.categorias.obter_por_nome(valido) is not None:
                raise RegraVioladaError(
                    "categoria_duplicada", "Já existe uma categoria com esse nome."
                )
            ordem = max((c.ordem for c in taxonomia.categorias), default=0) + 1
            categoria = Categoria.nova(valido, ordem=ordem)
            uow.categorias.adicionar(categoria)
            self._auditar(
                uow,
                admin,
                AcaoAuditoria.CRIACAO,
                TipoItemAuditoria.CATEGORIA,
                categoria.id,
                valido.valor,
                None,
                {"nome": valido.valor},
            )
            uow.commit()
        return taxonomia.vista(categoria)

    def renomear_categoria(
        self, admin: AdminAutenticado, categoria_id: UUID, nome: str
    ) -> CategoriaVista:
        valido = NomeCategoria(nome)
        with self._transacao("renomear categoria") as (uow, taxonomia):
            categoria = taxonomia.categoria(categoria_id)
            mesma_chave = uow.categorias.obter_por_nome(valido)
            if mesma_chave is not None and mesma_chave.id != categoria_id:
                raise RegraVioladaError(
                    "categoria_duplicada", "Já existe uma categoria com esse nome."
                )
            antes = categoria.nome.valor
            categoria.renomear(valido)
            uow.categorias.salvar(categoria)
            self._auditar(
                uow,
                admin,
                AcaoAuditoria.EDICAO,
                TipoItemAuditoria.CATEGORIA,
                categoria.id,
                valido.valor,
                {"nome": antes},
                {"nome": valido.valor},
            )
            vista = taxonomia.vista(
                categoria, uow.produtos.contar_por_categoria, uow.produtos.contar_por_subcategoria
            )
            uow.commit()
        return vista

    def excluir_categoria(self, admin: AdminAutenticado, categoria_id: UUID) -> None:
        with self._transacao("excluir categoria") as (uow, taxonomia):
            categoria = taxonomia.categoria(categoria_id)
            vinculados = uow.produtos.contar_por_categoria(categoria_id)
            if vinculados:
                raise RegraVioladaError(
                    "categoria_com_produtos",
                    f"A categoria tem {_quantidade(vinculados)}. Mova os produtos para outra "
                    "categoria antes de excluir.",
                )
            self._auditar(
                uow,
                admin,
                AcaoAuditoria.EXCLUSAO,
                TipoItemAuditoria.CATEGORIA,
                categoria.id,
                categoria.nome.valor,
                {
                    "nome": categoria.nome.valor,
                    "subcategorias": [s.nome.valor for s in categoria.subcategorias],
                },
                None,
            )
            tocadas: set[UUID] = set()
            for sub in list(categoria.subcategorias):
                tocadas |= self._remover_sub(uow, admin, taxonomia, categoria, sub)
            uow.categorias.remover(categoria_id)
            self._salvar(uow, taxonomia, tocadas - {categoria_id})
            uow.commit()

    # ---------- subcategorias ----------

    def criar_subcategoria(
        self,
        admin: AdminAutenticado,
        categoria_id: UUID,
        nome: str,
        ligadas_ids: Sequence[UUID],
    ) -> SubcategoriaVista:
        valido = NomeSubcategoria(nome)
        with self._transacao("criar subcategoria") as (uow, taxonomia):
            categoria = taxonomia.categoria(categoria_id)
            novas = taxonomia.resolver(ligadas_ids)
            sub = categoria.adicionar_subcategoria(valido)
            taxonomia.registrar(sub)
            uow.categorias.salvar(categoria)
            self._auditar(
                uow,
                admin,
                AcaoAuditoria.CRIACAO,
                TipoItemAuditoria.SUBCATEGORIA,
                sub.id,
                valido.valor,
                None,
                {"nome": valido.valor, "categoria": categoria.nome.valor},
            )
            tocadas = self._trocar_ligacoes(uow, admin, taxonomia, sub, novas)
            self._salvar(uow, taxonomia, tocadas | {categoria_id})
            uow.commit()
        return taxonomia.vista_sub(sub)

    def editar_subcategoria(
        self,
        admin: AdminAutenticado,
        categoria_id: UUID,
        subcategoria_id: UUID,
        nome: str,
        ligadas_ids: Sequence[UUID],
    ) -> SubcategoriaVista:
        valido = NomeSubcategoria(nome)
        with self._transacao("editar subcategoria") as (uow, taxonomia):
            sub = taxonomia.subcategoria_de(categoria_id, subcategoria_id)
            novas = taxonomia.resolver(ligadas_ids, propria=subcategoria_id)
            categoria = taxonomia.categoria(categoria_id)
            antes = sub.nome.valor
            categoria.renomear_subcategoria(subcategoria_id, valido)
            self._auditar(
                uow,
                admin,
                AcaoAuditoria.EDICAO,
                TipoItemAuditoria.SUBCATEGORIA,
                sub.id,
                valido.valor,
                {"nome": antes},
                {"nome": valido.valor},
            )
            tocadas = self._trocar_ligacoes(uow, admin, taxonomia, sub, novas)
            self._salvar(uow, taxonomia, tocadas | {categoria_id})
            vista = taxonomia.vista_sub(sub, uow.produtos.contar_por_subcategoria)
            uow.commit()
        return vista

    def excluir_subcategoria(
        self, admin: AdminAutenticado, categoria_id: UUID, subcategoria_id: UUID
    ) -> None:
        with self._transacao("excluir subcategoria") as (uow, taxonomia):
            sub = taxonomia.subcategoria_de(categoria_id, subcategoria_id)
            vinculados = uow.produtos.contar_por_subcategoria(subcategoria_id)
            if vinculados:
                raise RegraVioladaError(
                    "subcategoria_com_produtos",
                    f"A subcategoria tem {_quantidade(vinculados)}. Mova os produtos para outra "
                    "subcategoria antes de excluir.",
                )
            categoria = taxonomia.categoria(categoria_id)
            tocadas = self._remover_sub(uow, admin, taxonomia, categoria, sub)
            uow.categorias.remover_subcategoria(sub.id)
            self._salvar(uow, taxonomia, tocadas | {categoria_id})
            uow.commit()

    def _remover_sub(
        self,
        uow: UnitOfWorkPort,
        admin: AdminAutenticado,
        taxonomia: _Taxonomia,
        categoria: Categoria,
        sub: Subcategoria,
    ) -> set[UUID]:
        """Exclui a subcategoria e desfaz as ligações dela (RN-12), auditando cada uma."""
        self._auditar(
            uow,
            admin,
            AcaoAuditoria.EXCLUSAO,
            TipoItemAuditoria.SUBCATEGORIA,
            sub.id,
            sub.nome.valor,
            {"nome": sub.nome.valor, "categoria": categoria.nome.valor},
            None,
        )
        tocadas = self._trocar_ligacoes(uow, admin, taxonomia, sub, [])
        categoria.remover_subcategoria(sub.id)
        return tocadas
