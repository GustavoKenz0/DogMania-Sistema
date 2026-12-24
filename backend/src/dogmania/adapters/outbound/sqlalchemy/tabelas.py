"""Tabelas do banco (SQLAlchemy Core). O domínio não conhece este módulo."""

from __future__ import annotations

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    Numeric,
    String,
    Table,
    Text,
    Uuid,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB

from dogmania.domain.valores import (
    DESCRICAO_MAX,
    NOME_CATEGORIA_MAX,
    NOME_PRODUTO_MAX,
    NOME_SUBCATEGORIA_MAX,
    SELO_MAX,
    URL_IMAGEM_MAX,
)

metadata = MetaData(
    naming_convention={
        "pk": "pk_%(table_name)s",
        "fk": "fk_%(table_name)s_%(column_0_name)s",
        "ck": "ck_%(table_name)s_%(constraint_name)s",
        "uq": "uq_%(table_name)s_%(column_0_name)s",
        "ix": "ix_%(table_name)s_%(column_0_name)s",
    }
)

categorias = Table(
    "categorias",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("nome", String(NOME_CATEGORIA_MAX), nullable=False),
    Column("ordem", Integer, nullable=False),
    Column("criado_em", DateTime(timezone=True), nullable=False, server_default=func.now()),
    CheckConstraint("lower(nome) <> 'todos'", name="nome_nao_todos"),
    Index("uq_categorias_nome_sem_caixa", func.lower(Column("nome")), unique=True),
)

subcategorias = Table(
    "subcategorias",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column(
        "categoria_id",
        Uuid,
        ForeignKey("categorias.id", ondelete="CASCADE"),
        nullable=False,
    ),
    Column("nome", String(NOME_SUBCATEGORIA_MAX), nullable=False),
    Column("ordem", Integer, nullable=False),
    Index(
        "uq_subcategorias_nome_por_categoria",
        Column("categoria_id"),
        func.lower(Column("nome")),
        unique=True,
    ),
)

# ADR-005: ligações da RN-12, simétricas. Cada par é guardado uma vez (a < b); excluir uma
# subcategoria desfaz as ligações dela (CASCADE). Migração 0003.
ligacoes_subcategorias = Table(
    "ligacoes_subcategorias",
    metadata,
    Column(
        "subcategoria_a_id",
        Uuid,
        ForeignKey("subcategorias.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "subcategoria_b_id",
        Uuid,
        ForeignKey("subcategorias.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    CheckConstraint("subcategoria_a_id < subcategoria_b_id", name="par_ordenado"),
    Index("ix_ligacoes_subcategorias_subcategoria_b_id", "subcategoria_b_id"),
)

produtos = Table(
    "produtos",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("nome", String(NOME_PRODUTO_MAX), nullable=False),
    Column("descricao", Text, nullable=False),
    Column("preco", Numeric(9, 2), nullable=False),
    Column("categoria_id", Uuid, ForeignKey("categorias.id", ondelete="RESTRICT"), nullable=False),
    Column(
        "subcategoria_id",
        Uuid,
        ForeignKey("subcategorias.id", ondelete="RESTRICT"),
        nullable=True,
    ),
    Column("subcategoria_legada", String(NOME_SUBCATEGORIA_MAX), nullable=True),
    Column("selo", String(SELO_MAX), nullable=True),
    Column("imagem_url", String(URL_IMAGEM_MAX), nullable=True),
    Column("imagem_chave", String(255), nullable=True),
    # ADR-013: as outras fotos, em ordem: [{"url": ...} | {"chave": ...}].
    Column("imagens_extras", JSONB, nullable=False, server_default="[]"),
    Column("disponibilidade", String(20), nullable=False),
    Column("chave_idempotencia", Uuid, nullable=True, unique=True),
    Column("criado_em", DateTime(timezone=True), nullable=False),
    Column("atualizado_em", DateTime(timezone=True), nullable=False),
    CheckConstraint("preco > 0 and preco <= 500000", name="preco_faixa"),
    CheckConstraint(f"char_length(descricao) <= {DESCRICAO_MAX}", name="descricao_tamanho"),
    CheckConstraint("disponibilidade in ('a_venda', 'sem_estoque')", name="disponibilidade_valida"),
    CheckConstraint("(imagem_url is null) <> (imagem_chave is null)", name="uma_imagem"),
    CheckConstraint(
        "jsonb_typeof(imagens_extras) = 'array' and jsonb_array_length(imagens_extras) <= 5",
        name="imagens_extras_limite",
    ),
    Index("ix_produtos_categoria_id", "categoria_id"),
    Index("ix_produtos_subcategoria_id", "subcategoria_id"),
    Index("ix_produtos_vitrine", "disponibilidade", Column("criado_em").desc()),
)

contas_admin = Table(
    "contas_admin",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("email", String(254), nullable=False),
    Column("senha_hash", String(255), nullable=False),
    Column("papel", String(20), nullable=False),
    Column("ativa", Boolean, nullable=False, server_default="true"),
    Column("criado_em", DateTime(timezone=True), nullable=False, server_default=func.now()),
    CheckConstraint("papel in ('ADMIN', 'SUPER_ADMIN')", name="papel_valido"),
    Index("uq_contas_admin_email_sem_caixa", func.lower(Column("email")), unique=True),
)

sessoes_admin = Table(
    "sessoes_admin",
    metadata,
    Column("id", Uuid, primary_key=True),
    # Só o hash SHA-256 do token fica no banco; o token vai apenas no cookie HttpOnly.
    Column("token_hash", String(64), nullable=False, unique=True),
    Column("conta_id", Uuid, ForeignKey("contas_admin.id", ondelete="CASCADE"), nullable=False),
    Column("criada_em", DateTime(timezone=True), nullable=False),
    Column("expira_em", DateTime(timezone=True), nullable=False),
    Column("ultimo_uso_em", DateTime(timezone=True), nullable=False),
    Column("encerrada_em", DateTime(timezone=True), nullable=True),
    Index("ix_sessoes_admin_conta_id", "conta_id"),
)

# ADR-003, 2.4: links de recuperação de senha de uso único (migração 0002).
recuperacoes_senha = Table(
    "recuperacoes_senha",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("conta_id", Uuid, ForeignKey("contas_admin.id", ondelete="CASCADE"), nullable=False),
    # Só o hash SHA-256 do token; o token em claro vai apenas no e-mail.
    Column("token_hash", String(64), nullable=False, unique=True),
    Column("criada_em", DateTime(timezone=True), nullable=False),
    Column("expira_em", DateTime(timezone=True), nullable=False),
    Column("usada_em", DateTime(timezone=True), nullable=True),
    Index("ix_recuperacoes_senha_conta_id", "conta_id"),
)

registros_auditoria = Table(
    "registros_auditoria",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("ocorrido_em", DateTime(timezone=True), nullable=False),
    Column("conta_id", Uuid, nullable=False),
    Column("conta_papel", String(20), nullable=False),
    Column("acao", String(20), nullable=False),
    Column("tipo_item", String(20), nullable=False),
    Column("item_id", Uuid, nullable=False),
    Column("item_nome", String(NOME_PRODUTO_MAX), nullable=False),
    Column("antes", JSONB, nullable=True),
    Column("depois", JSONB, nullable=True),
    Index("ix_registros_auditoria_ocorrido_em", "ocorrido_em"),
    Index("ix_registros_auditoria_item_id", "item_id"),
)

# ---------- alertas operacionais (F15 · Lote 3 · ADR-010) ----------

situacoes_monitor = Table(
    "situacoes_monitor",
    metadata,
    Column("componente", String(20), primary_key=True),
    Column("iniciada_em", DateTime(timezone=True), nullable=False),
    Column("em_falha", Boolean, nullable=False),
    Column("falhas_seguidas", Integer, nullable=False),
    Column("desde", DateTime(timezone=True), nullable=True),
    Column("verificado_em", DateTime(timezone=True), nullable=True),
    CheckConstraint("componente in ('site', 'banco', 'backup')", name="componente_valido"),
)

eventos_alerta = Table(
    "eventos_alerta",
    metadata,
    Column("id", Uuid, primary_key=True),
    Column("tipo", String(20), nullable=False),
    Column("componente", String(20), nullable=False),
    Column("ocorrido_em", DateTime(timezone=True), nullable=False),
    Column("descricao", Text, nullable=False),
    Column("email_enviado", Boolean, nullable=False),
    CheckConstraint("tipo in ('falha', 'recuperacao')", name="tipo_valido"),
    CheckConstraint("componente in ('site', 'banco', 'backup')", name="componente_valido"),
    Index("ix_eventos_alerta_ocorrido_em", "ocorrido_em"),
)

# Gravada pelo serviço de backup (deploy/backup/backup.sh), lida pelo monitor do worker.
execucoes_backup = Table(
    "execucoes_backup",
    metadata,
    Column("id", Uuid, primary_key=True, server_default=func.gen_random_uuid()),
    Column("iniciado_em", DateTime(timezone=True), nullable=False),
    Column("terminado_em", DateTime(timezone=True), nullable=True),
    Column("sucesso", Boolean, nullable=False),
    Column("detalhe", Text, nullable=False),
    Index("ix_execucoes_backup_iniciado_em", "iniciado_em"),
)

# ---------- limite de tentativas (RF-COM-03 · ADR-012) ----------

tentativas = Table(
    "tentativas",
    metadata,
    Column("id", Uuid, primary_key=True, server_default=func.gen_random_uuid()),
    Column("chave", String(64), nullable=False),
    Column("ocorrido_em", DateTime(timezone=True), nullable=False),
    Index("ix_tentativas_chave_ocorrido_em", "chave", "ocorrido_em"),
    Index("ix_tentativas_ocorrido_em", "ocorrido_em"),
)
