"""Repositórios SQL do Lote 0. Só consultas parametrizadas (SQLAlchemy Core)."""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    Connection,
    Row,
    delete,
    func,
    insert,
    literal,
    or_,
    select,
    tuple_,
    update,
)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError

from dogmania.adapters.outbound.sqlalchemy import mapeamento as m
from dogmania.adapters.outbound.sqlalchemy.tabelas import (
    categorias,
    contas_admin,
    ligacoes_subcategorias,
    produtos,
    recuperacoes_senha,
    registros_auditoria,
    subcategorias,
)
from dogmania.application.ports.outbound.acesso import (
    ContaAdminRepositoryPort,
    RecuperacaoSenhaRepositoryPort,
)
from dogmania.application.ports.outbound.repositorios import (
    AuditoriaPort,
    CategoriaRepositoryPort,
    ContagemProdutos,
    ProdutoRepositoryPort,
)
from dogmania.domain.auditoria import RegistroAuditoria
from dogmania.domain.categoria import Categoria
from dogmania.domain.conta import ContaAdmin, EmailConta, Papel
from dogmania.domain.erros import RegraVioladaError, ValorInvalido
from dogmania.domain.produto import Produto
from dogmania.domain.valores import NomeCategoria

# ADR-005 2.7: chave do pg_advisory_xact_lock que serializa as escritas da taxonomia
# (categorias, subcategorias e ligações). Só este módulo usa esta chave.
TRAVA_ESCRITA_TAXONOMIA = 2026121503

_NOME_CATEGORIA_REPETIDO = ("categoria_duplicada", "Já existe uma categoria com esse nome.")
_NOME_SUBCATEGORIA_REPETIDO = (
    "subcategoria_duplicada",
    "Já existe uma subcategoria com esse nome nesta categoria.",
)
_COM_PRODUTOS = {
    "categoria": (
        "categoria_com_produtos",
        "A categoria tem produtos vinculados. Mova os produtos para outra categoria antes "
        "de excluir.",
    ),
    "subcategoria": (
        "subcategoria_com_produtos",
        "A subcategoria tem produtos vinculados. Mova os produtos para outra subcategoria "
        "antes de excluir.",
    ),
}
_FKS_DE_PRODUTO = {"fk_produtos_categoria_id", "fk_produtos_subcategoria_id"}


def traduzir_violacao(erro: IntegrityError, exclusao: str | None = None) -> Exception:
    """Violação que é regra de negócio vira ``RegraVioladaError`` (409), pelo nome da
    restrição que o PostgreSQL informa (``diag.constraint_name``):

    - índice único de nome (gravações simultâneas, RN-10);
    - FK RESTRICT de produtos ao excluir (``exclusao`` = "categoria" ou "subcategoria"):
      alguém cadastrou um produto entre a contagem e a exclusão.

    Qualquer outra violação segue como está (vira 503 no caso de uso)."""
    diag = getattr(erro.orig, "diag", None)
    restricao = getattr(diag, "constraint_name", None)
    if restricao == "uq_categorias_nome_sem_caixa":
        return RegraVioladaError(*_NOME_CATEGORIA_REPETIDO)
    if restricao == "uq_subcategorias_nome_por_categoria":
        return RegraVioladaError(*_NOME_SUBCATEGORIA_REPETIDO)
    if exclusao in _COM_PRODUTOS and restricao in _FKS_DE_PRODUTO:
        return RegraVioladaError(*_COM_PRODUTOS[exclusao])
    return erro


_CAMPO_DA_FK = {
    "fk_produtos_categoria_id": ("categoria_id", "não existe mais. Escolha outra."),
    "fk_produtos_subcategoria_id": ("subcategoria_id", "não existe mais. Escolha outra."),
}


def traduzir_classificacao(erro: IntegrityError) -> Exception:
    """Categoria ou subcategoria excluída entre a conferência e a gravação do produto: o erro é
    do campo (422), não do serviço."""
    restricao = getattr(getattr(erro.orig, "diag", None), "constraint_name", None)
    campo = _CAMPO_DA_FK.get(restricao or "")
    return ValorInvalido(*campo) if campo else erro


class CategoriaRepositorySql(CategoriaRepositoryPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def _ligacoes(self, sub_ids: list[UUID]) -> dict[UUID, set[UUID]]:
        """Ligações (ADR-005) de cada subcategoria, nos dois sentidos."""
        a, b = (
            ligacoes_subcategorias.c.subcategoria_a_id,
            ligacoes_subcategorias.c.subcategoria_b_id,
        )
        pares = self._c.execute(select(a, b).where(or_(a.in_(sub_ids), b.in_(sub_ids)))).all()
        ligacoes: dict[UUID, set[UUID]] = {}
        for x, y in pares:
            ligacoes.setdefault(x, set()).add(y)
            ligacoes.setdefault(y, set()).add(x)
        return ligacoes

    def _montar(self, linhas_categoria: Sequence[Row[Any]]) -> list[Categoria]:
        if not linhas_categoria:
            return []
        ids = [linha.id for linha in linhas_categoria]
        subs = self._c.execute(
            select(subcategorias)
            .where(subcategorias.c.categoria_id.in_(ids))
            .order_by(subcategorias.c.ordem, subcategorias.c.nome)
        ).all()
        por_categoria: dict[UUID, list[Row[Any]]] = {i: [] for i in ids}
        for sub in subs:
            por_categoria[sub.categoria_id].append(sub)
        ligacoes = self._ligacoes([sub.id for sub in subs]) if subs else {}
        return [
            m.categoria_de(linha, por_categoria[linha.id], ligacoes) for linha in linhas_categoria
        ]

    def listar(self) -> list[Categoria]:
        linhas = self._c.execute(
            select(categorias).order_by(categorias.c.ordem, categorias.c.nome)
        ).all()
        return self._montar(linhas)

    def obter(self, categoria_id: UUID) -> Categoria | None:
        linhas = self._c.execute(select(categorias).where(categorias.c.id == categoria_id)).all()
        encontradas = self._montar(linhas)
        return encontradas[0] if encontradas else None

    def obter_por_nome(self, nome: NomeCategoria) -> Categoria | None:
        linhas = self._c.execute(
            select(categorias).where(func.lower(categorias.c.nome) == nome.valor.lower())
        ).all()
        encontradas = self._montar(linhas)
        return encontradas[0] if encontradas else None

    def adicionar(self, categoria: Categoria) -> None:
        try:
            self._c.execute(
                insert(categorias).values(
                    id=categoria.id, nome=categoria.nome.valor, ordem=categoria.ordem
                )
            )
            self._gravar_subcategorias(categoria)
        except IntegrityError as erro:
            raise traduzir_violacao(erro) from erro

    def salvar(self, categoria: Categoria) -> None:
        """Não destrutivo (ADR-005 2.7): não apaga subcategoria ausente do objeto, só grava
        as linhas que mudaram e só os pares de ligação que mudaram."""
        try:
            self._c.execute(
                update(categorias)
                .where(categorias.c.id == categoria.id)
                .values(nome=categoria.nome.valor, ordem=categoria.ordem)
            )
            self._gravar_subcategorias(categoria)
        except IntegrityError as erro:
            raise traduzir_violacao(erro) from erro

    def _gravar_subcategorias(self, categoria: Categoria) -> None:
        existentes = {
            linha.id: (linha.nome, linha.ordem)
            for linha in self._c.execute(
                select(subcategorias.c.id, subcategorias.c.nome, subcategorias.c.ordem).where(
                    subcategorias.c.categoria_id == categoria.id
                )
            )
        }
        for sub in categoria.subcategorias:
            valores = m.subcategoria_para_linha(sub)
            atual = existentes.get(sub.id)
            if atual is None:
                self._c.execute(insert(subcategorias).values(**valores))
            elif atual != (sub.nome.valor, sub.ordem):
                self._c.execute(
                    update(subcategorias).where(subcategorias.c.id == sub.id).values(**valores)
                )
        self._gravar_ligacoes(categoria)

    def _gravar_ligacoes(self, categoria: Categoria) -> None:
        """Insere e apaga só os pares que mudaram nas subcategorias do objeto."""
        ids = [s.id for s in categoria.subcategorias]
        if not ids:
            return
        a, b = (
            ligacoes_subcategorias.c.subcategoria_a_id,
            ligacoes_subcategorias.c.subcategoria_b_id,
        )
        atuais = {
            (x, y) for x, y in self._c.execute(select(a, b).where(or_(a.in_(ids), b.in_(ids))))
        }
        desejados = {
            (min(s.id, outra), max(s.id, outra))
            for s in categoria.subcategorias
            for outra in s.ligadas_ids
            if outra != s.id
        }
        sobrando = atuais - desejados
        if sobrando:
            self._c.execute(
                delete(ligacoes_subcategorias).where(tuple_(a, b).in_(sorted(sobrando)))
            )
        faltando = desejados - atuais
        if faltando:
            # ON CONFLICT: a mesma ligação gravada por outra transação não vira erro (RN-45).
            self._c.execute(
                pg_insert(ligacoes_subcategorias).on_conflict_do_nothing(),
                [{"subcategoria_a_id": x, "subcategoria_b_id": y} for x, y in sorted(faltando)],
            )

    def remover_subcategoria(self, subcategoria_id: UUID) -> None:
        """Exclusão explícita; as ligações saem junto (ON DELETE CASCADE)."""
        try:
            self._c.execute(delete(subcategorias).where(subcategorias.c.id == subcategoria_id))
        except IntegrityError as erro:
            raise traduzir_violacao(erro, "subcategoria") from erro

    def remover(self, categoria_id: UUID) -> None:
        try:
            self._c.execute(delete(categorias).where(categorias.c.id == categoria_id))
        except IntegrityError as erro:
            raise traduzir_violacao(erro, "categoria") from erro

    def bloquear_para_escrita(self) -> None:
        """Trava de transação: liberada sozinha no commit ou no rollback (ADR-005 2.7)."""
        self._c.execute(
            select(func.pg_advisory_xact_lock(literal(TRAVA_ESCRITA_TAXONOMIA, BigInteger)))
        )


class ProdutoRepositorySql(ProdutoRepositoryPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def obter(self, produto_id: UUID) -> Produto | None:
        linha = self._c.execute(select(produtos).where(produtos.c.id == produto_id)).first()
        return m.produto_de(linha) if linha else None

    def obter_para_edicao(self, produto_id: UUID) -> Produto | None:
        # FOR NO KEY UPDATE: trava outras edições sem travar as checagens de chave estrangeira.
        linha = self._c.execute(
            select(produtos).where(produtos.c.id == produto_id).with_for_update(key_share=True)
        ).first()
        return m.produto_de(linha) if linha else None

    def obter_por_chave_idempotencia(self, chave: UUID) -> Produto | None:
        linha = self._c.execute(
            select(produtos).where(produtos.c.chave_idempotencia == chave)
        ).first()
        return m.produto_de(linha) if linha else None

    def adicionar(self, produto: Produto, chave_idempotencia: UUID | None = None) -> bool:
        """Com a chave em uso por outra transação, espera ela terminar: se confirmou, não
        insere; se desfez, insere (ADR-008 2.3)."""
        comando = (
            pg_insert(produtos)
            .values(**m.produto_para_linha(produto), chave_idempotencia=chave_idempotencia)
            .on_conflict_do_nothing(index_elements=[produtos.c.chave_idempotencia])
            .returning(produtos.c.id)
        )
        try:
            return self._c.execute(comando).first() is not None
        except IntegrityError as erro:
            raise traduzir_classificacao(erro) from erro

    def salvar(self, produto: Produto) -> None:
        try:
            self._c.execute(
                update(produtos)
                .where(produtos.c.id == produto.id)
                .values(**m.produto_para_linha(produto))
            )
        except IntegrityError as erro:
            raise traduzir_classificacao(erro) from erro

    def remover(self, produto_id: UUID) -> None:
        self._c.execute(delete(produtos).where(produtos.c.id == produto_id))

    def contar_por_categoria(self, categoria_id: UUID) -> int:
        return int(
            self._c.execute(
                select(func.count()).where(produtos.c.categoria_id == categoria_id)
            ).scalar_one()
        )

    def contar_por_subcategoria(self, subcategoria_id: UUID) -> int:
        return int(
            self._c.execute(
                select(func.count()).where(produtos.c.subcategoria_id == subcategoria_id)
            ).scalar_one()
        )

    def contar_por_classificacao(self) -> ContagemProdutos:
        por_categoria: Counter[UUID] = Counter()
        por_subcategoria: Counter[UUID] = Counter()
        chaves = (produtos.c.categoria_id, produtos.c.subcategoria_id)
        for categoria_id, subcategoria_id, total in self._c.execute(
            select(*chaves, func.count()).group_by(*chaves)
        ):
            por_categoria[categoria_id] += total
            if subcategoria_id is not None:
                por_subcategoria[subcategoria_id] += total
        return ContagemProdutos(por_categoria, por_subcategoria)


class AuditoriaSql(AuditoriaPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def registrar(self, registro: RegistroAuditoria) -> None:
        self._c.execute(insert(registros_auditoria).values(**m.auditoria_para_linha(registro)))


def _conta_de(linha: Row[Any]) -> ContaAdmin:
    return ContaAdmin(
        id=linha.id,
        email=EmailConta(linha.email),
        senha_hash=linha.senha_hash,
        papel=Papel(linha.papel),
        ativa=linha.ativa,
    )


class ContaAdminRepositorySql(ContaAdminRepositoryPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def obter(self, conta_id: UUID) -> ContaAdmin | None:
        linha = self._c.execute(select(contas_admin).where(contas_admin.c.id == conta_id)).first()
        return _conta_de(linha) if linha else None

    def obter_por_email(self, email: EmailConta) -> ContaAdmin | None:
        linha = self._c.execute(
            select(contas_admin).where(func.lower(contas_admin.c.email) == email.valor)
        ).first()
        return _conta_de(linha) if linha else None

    def adicionar(self, conta: ContaAdmin) -> None:
        self._c.execute(
            insert(contas_admin).values(
                id=conta.id,
                email=conta.email.valor,
                senha_hash=conta.senha_hash,
                papel=conta.papel.value,
                ativa=conta.ativa,
            )
        )

    def salvar(self, conta: ContaAdmin) -> None:
        self._c.execute(
            update(contas_admin)
            .where(contas_admin.c.id == conta.id)
            .values(senha_hash=conta.senha_hash, papel=conta.papel.value, ativa=conta.ativa)
        )


class RecuperacaoSenhaSql(RecuperacaoSenhaRepositoryPort):
    def __init__(self, conexao: Connection) -> None:
        self._c = conexao

    def registrar(
        self, conta_id: UUID, token_hash: str, criada_em: datetime, expira_em: datetime
    ) -> None:
        self._c.execute(
            update(recuperacoes_senha)
            .where(
                recuperacoes_senha.c.conta_id == conta_id,
                recuperacoes_senha.c.usada_em.is_(None),
            )
            .values(usada_em=criada_em)
        )
        self._c.execute(
            insert(recuperacoes_senha).values(
                id=uuid4(),
                conta_id=conta_id,
                token_hash=token_hash,
                criada_em=criada_em,
                expira_em=expira_em,
            )
        )

    def consumir(self, token_hash: str, agora: datetime) -> UUID | None:
        """Um único UPDATE condicional: dois usos simultâneos do link não passam os dois."""
        conta_id: UUID | None = self._c.execute(
            update(recuperacoes_senha)
            .where(
                recuperacoes_senha.c.token_hash == token_hash,
                recuperacoes_senha.c.usada_em.is_(None),
                recuperacoes_senha.c.expira_em > agora,
            )
            .values(usada_em=agora)
            .returning(recuperacoes_senha.c.conta_id)
        ).scalar_one_or_none()
        return conta_id
