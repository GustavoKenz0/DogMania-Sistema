---
id: ADR-004
title: Catálogo público (Lote 1B — F04, F05, F06)
type: adr
status: aprovado
date: 2026-12-15
roles: [tech-lead, appsec-security, mid-development, qa-sdet, product-design]
---

# ADR-004 — Catálogo público (Lote 1B)

**Status:** Aprovado pelo `tech-lead` em 15/12/2026, incluindo a mudança de contrato da seção 3.
**Papéis:** `tech-lead` (contrato e portas), `appsec-security`, `mid-development`, `qa-sdet`, `product-design`

## 1. Contexto

O [ADR-002](ADR-002-contrato-v0-e-portas.md) congelou as rotas `GET /api/produtos`, `/api/produtos/{id}`, `/relacionados` e `/api/destaques` e a porta `CatalogoPublicoPort`. A RN-12 passou a ter várias ligações por subcategoria ([ADR-005](ADR-005-categorias.md)), e o 1C é dono de `domain/classificacao.py`, ponto único de leitura das ligações.

## 2. Decisões

### 2.1 Casos de uso e portas de entrada

`application/ports/inbound/catalogo.py` e `application/use_cases/catalogo.py`: `BuscarCatalogo`, `ObterProdutoPublico`, `ListarRelacionados` e `ListarDestaques`. Eles leem a taxonomia pelo `UnitOfWorkPort` (nomes atuais da categoria e da subcategoria) e os produtos pela `CatalogoPublicoPort`, e devolvem `ProdutoPublico`, sem disponibilidade nem dados do painel.

- Produto fora do catálogo (inexistente, excluído ou Sem estoque) → `ItemNaoEncontrado` → **404 idêntico** nos três casos, sem dado do item (RN-19, RN-28). Os relacionados de um produto fora do catálogo também dão 404.
- Falha de infraestrutura → `CatalogoIndisponivel` (subclasse de `ServicoIndisponivel`) → **503 `servico_indisponivel`**, com mensagem própria do catálogo. A falha é registrada em nível `error` com o rastro, para um defeito não se esconder como queda. Nunca vira lista vazia nem "não encontrado" (RF-CLI-09). O 503 não foi declarado nas rotas públicas, para não mudar o contrato (como o 500).
- Imagem enviada (`chave`) vira `/imagens/<chave>` (`bootstrap.url_imagem_armazenada`, servida pelo Caddy, ADR-001). O Lote 2B troca por `ArmazenamentoImagemPort.url_publica`.

### 2.2 `FiltroCatalogo` (mudança na porta do Lote 0)

As ligações da RN-12 são resolvidas **no caso de uso**, só com `classificacao.subcategorias_equivalentes` e `classificacao.subcategorias_ligadas_a_categoria`, e chegam ao adaptador como conjuntos de ids:

| Campo | Antes | Agora |
| --- | --- | --- |
| `subcategoria_id` | id da subcategoria | substituído por `subcategorias: frozenset[UUID] \| None` (a escolhida + equivalentes; conjunto vazio = nada) |
| — | — | `subcategorias_da_categoria: frozenset[UUID]`: subcategorias de outras categorias ligadas a esta |
| — | — | `ordem: OrdemCatalogo` (`recentes`, `menor_preco`, `maior_preco`, `nome`), em `application/catalogo_tipos.py`, módulo neutro usado pelas portas de entrada e de saída |
| `pagina` | `PedidoPagina()` (24) | `PedidoPagina(tamanho=12)` (RN-48) |

Filtro por categoria = produto da categoria **ou** de uma subcategoria ligada a ela. Assim, "Rações" mostra a ração cadastrada em "Cães › Ração", e "Cães" mostra a cadastrada em "Rações › Ração para cães" (RN-12, RN-25). Sem ligação cadastrada, nada é inferido pelo nome (RN-12).

Consequência: o adaptador SQL **não lê a tabela de ligações** e não é afetado pela troca de modelo do 1C. O adaptador em memória deixou de ler `associada_a_id`.

### 2.3 Consulta SQL (`adapters/outbound/sqlalchemy/catalogo.py`)

- Toda consulta parte de `disponibilidade = 'a_venda'`.
- Busca: `dogmania_normalizar(nome || ' ' || descricao) LIKE '%' || escape(dogmania_normalizar(:termo)) || '%' ESCAPE '\'`, a mesma expressão do índice `ix_produtos_busca_trgm` (0001). O termo é **normalizado primeiro e escapado depois**, no próprio SQL (`replace` de `\`, `%` e `_`), para nada que o `unaccent` produza virar curinga. O caso de uso tira os caracteres de controle (`\x00` derrubava o psycopg) e as bordas em branco; termo vazio = sem busca. Um teste de integração confirma o índice pelo `EXPLAIN`.
- Ordenação estável, igual no adaptador em memória: recentes = `criado_em DESC, id`; menor/maior preço = `preco`, depois `criado_em DESC, id`; nome = `dogmania_normalizar(nome) COLLATE "C", id`. Relacionados e destaques = `criado_em DESC, id DESC`.
- Página e total no mesmo snapshot: `count(*) OVER ()` na consulta da página. Só se a página vier vazia há uma contagem separada.
- Página absurda (deslocamento acima de 2³¹−1, o limite do OFFSET) não chega ao banco como OFFSET: só a contagem roda e a resposta é 200 com a lista vazia (RN-48).
- Relacionados: mesma **categoria principal** (`categoria_id`), sem o próprio, até 4, sem completar (RN-29). As ligações da RN-12 não entram: a regra fala de categoria principal.

### 2.4 Tela

- Rotas `/catalogo` e `/produto/:id`. O endereço do catálogo usa os nomes do contrato (`busca`, `categoria`, `subcategoria`) mais `pagina` (só a partir da 2). A leitura e a validação dos filtros são as do Lote 1D (`componentes/navegacao/filtrosCatalogo.ts`), para o cabeçalho e a página não divergirem.
- Endereço inválido (página não numérica, zero, negativa, fracionária ou acima de 10.000; id que não é UUID; categoria inexistente; subcategoria de outra categoria; ordem desconhecida) é reescrito na forma canônica, sem erro (RN-26, RN-48). Página além do fim volta à primeira, inclusive quando não há nenhum resultado.
- Falha **e serviço fora do ar** (503 ou rede), no catálogo e na página do produto: "Não foi possível confirmar a disponibilidade…", "Tentar novamente" e WhatsApp da loja (RF-CLI-09; decisão do `tech-lead` na revisão de 15/12/2026). Falha só nos relacionados: a seção some.
- WhatsApp (RN-32): link oficial validado por `linksDaLoja.linkWhatsapp` (1D) + `text=` com `encodeURIComponent`. Cartão: "Olá! Tenho interesse no produto {nome} ({preço}). Ele está disponível?". Página: também categoria, entrega ou retirada e formas de pagamento. Nenhuma mensagem afirma venda, pedido ou reserva (RN-33, RN-34).
- Rodapé: tudo de `GET /api/loja`. Links externos com `target="_blank"` e `rel="noopener noreferrer"`; Instagram só vira link se for `https` de `instagram.com`; telefones viram `tel:+55…`. Em falha, aviso discreto sem `role="alert"` (aparece em todas as páginas) e nova tentativa.

### 2.5 Dados da loja (RN-35 v2.1)

`config/loja.py` estava com os horários da versão 2.0 (só sábado). Agora: "Segunda a sexta" 08:30–19:00 e "Sábado" 08:30–13:00 (12:30 desde 28/12/2026, RN-35). "Domingo: fechado." vai em `observacao_horarios`, porque o esquema `Horario` só tem abertura e fechamento.

### 2.6 Segurança (STRIDE, `appsec-security`)

| Ameaça | Tratamento |
| --- | --- |
| Information disclosure (item Sem estoque) | Filtro `a_venda` em todas as consultas; 404 com o mesmo corpo para inexistente e Sem estoque; testes de contrato procuram o nome do item oculto na resposta; `Cache-Control: no-store` em `/api/produtos*` e `/api/destaques` (middleware de `seguranca.py`), para o Sem estoque valer na hora (RN-19) |
| Tampering (injeção) | SQLAlchemy Core com parâmetros; curingas do LIKE escapados; ids validados como UUID na borda |
| DoS | Termo até 100, `tamanho` até 60 (contrato); índice trigram; página absurda não vira OFFSET; caracteres de controle removidos; página no endereço limitada a 10.000 na tela |
| Links externos | `noopener noreferrer`; WhatsApp e Instagram só de hosts esperados |

## 3. Mudança de contrato: parâmetro `ordem` (aprovada em 15/12/2026)

**Problema:** a RN-48 manda oferecer menor preço, maior preço e nome (A–Z), mas `GET /api/produtos` no contrato v0 **não tem parâmetro de ordenação**. O lote foi instruído a não mudar o contrato. Ordenar na tela não resolve, porque a API devolve 12 itens por página.

**Decisão do `tech-lead` (15/12/2026):** aprovado o parâmetro opcional `ordem`, com os valores abaixo e texto livre: valor desconhecido volta a `recentes` sem erro (RN-48).

**Implementado:**

| Rota | Acréscimo |
| --- | --- |
| `GET /api/produtos` | parâmetro opcional `ordem` (enum `recentes`, `menor_preco`, `maior_preco`, `nome`; padrão `recentes`) |

- Na API, `ordem: str | None` (sem limite de tamanho, para nunca dar 422), convertido no adaptador HTTP por `ordem_do_catalogo`: valor desconhecido, vazio ou com outra caixa → `recentes`.
- Na tela: seletor "Ordenar por" (Mais recentes, Menor preço, Maior preço, Nome (A–Z)) em `/catalogo`. A `ordem` fica no endereço depois de busca, categoria e subcategoria e antes de `pagina`, é omitida quando é a padrão e é preservada na paginação e na troca de filtros. Trocar a ordem volta à página 1.
- `openapi-v0.json` e `esquema.d.ts` regerados a partir do código (com as mudanças do ADR-005 já na árvore).

## 4. Riscos aceitos e pendências (revisão independente, 15/12/2026)

| Item | Situação |
| --- | --- |
| Imagem enviada (`/imagens/<chave>`) continua servida, e em cache, depois de o produto ficar Sem estoque | Risco aceito. O endereço não é listado em lugar nenhum do site público; o tratamento (cache e remoção) fica com o **Lote 2B**, dono das imagens |
| Três `GET /api/loja` por página (cabeçalho, rodapé e catálogo ou produto) | Pendência para o **Lote 4** (compartilhar uma só carga, por exemplo um contexto da loja) |

## 5. Consequências

- O F04 fica completo, com a ordenação escolhida pelo visitante.
- O Lote 2B trocou `url_imagem_armazenada` por `ArmazenamentoImagemPort.url_publica` (ADR-008).
- A integração SQL (`tests/integration/test_catalogo_sql.py`) só roda no CI com Postgres. Localmente há um teste de caixa branca do SQL gerado (`tests/unit/test_catalogo_sql_compilado.py`).
