---
id: RTM
title: Grafo de rastreabilidade
type: traceability
status: lote-1
date: 2026-12-15
---

# Grafo de rastreabilidade — Dogmania

Liga **Regra/Requisito ↔ Função ↔ Porta/Caso de uso ↔ Classe ↔ Tabela ↔ Testes**. O Lote 0 ([US-L0](../backlog/user-stories/US-L0-fundacao.md)) já ligou portas, classes e tabelas de cada função; os **testes** de cada função ficam com o lote dono (handoff 1 e 6 de `.agents/rules/agent_orchestration.md`). Uma função sem testes ligados não está concluída. Contrato e portas: [ADR-002](../architecture/adrs/ADR-002-contrato-v0-e-portas.md).

Situação da onda do Lote 1 (1B, 1C, 1D) em 15/12/2026, conferida pelo `quality-auditor`: todos os arquivos de teste citados abaixo existem; unitários, contrato, Vitest e E2E (`catalogo.spec.ts`, `categorias-admin.spec.ts`, `home-navegacao.spec.ts`, mais a regressão dos Lotes 0 e 1A) verdes localmente. Os marcados **(CI verde em 16/12/2026 com PostgreSQL (run 49742870221))** foram escritos e ainda não rodaram.

| Função | Lote | Regras | Requisitos funcionais | História | Portas | Classes | Tabelas | Testes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| L0 Fundação | 0 | RN-05 a RN-14, RN-18, RN-35, RN-38, RN-39 | RF-CLI-09, RF-OPS-04 | [US-L0](../backlog/user-stories/US-L0-fundacao.md) | todas (ADR-002) | domínio completo | migração 0001 | backend/tests, frontend/src/**/*.test.tsx, e2e |
| F01 Home e banners | 1D | RN-22, RN-30, RN-41, RN-46, RN-47 | RF-CLI-01, RNF-27 a RNF-31 | [US-F01](../backlog/user-stories/US-F01.md) · [ADR-006](../architecture/adrs/ADR-006-navegacao-e-home.md) | CatalogoPublicoPort.destaques (1B), ObterDadosLojaPort | Produto · frontend: PaginaInicial, Carrossel, useCarrossel, escolherDestaques, formatarPreco, banners | produtos | destaques.test.ts, useCarrossel.test.tsx, Carrossel.test.tsx (srcset e prioridade, RNF-05), orcamento/imagens.test.ts (RNF-05), PaginaInicial.test.tsx, linksDaLoja.test.ts, home-navegacao.spec.ts · destaques sem Sem estoque: test_casos_de_uso_catalogo.py, test_api_catalogo.py, test_catalogo_sql.py (CI verde em 16/12/2026 com PostgreSQL (run 49742870221)) |
| F02 Navegação | 1D | RN-09, RN-24, RN-26, RN-46 | RF-CLI-02, RF-NAV-01, RNF-27, RNF-29, RNF-31 | [US-F02](../backlog/user-stories/US-F02.md) · [ADR-006](../architecture/adrs/ADR-006-navegacao-e-home.md) | CategoriaRepositoryPort (GET /api/categorias, 1C), ObterDadosLojaPort | Categoria · frontend: Cabecalho, MenuCategorias, BuscaCabecalho, estadoMenu, filtrosCatalogo, linksDaLoja | categorias, subcategorias | estadoMenu.test.ts, filtrosCatalogo.test.ts, Cabecalho.test.tsx, rotasDiretas.test.tsx, Layout.test.tsx, home-navegacao.spec.ts, fundacao.spec.ts |
| F03 Categorias | 1C | RN-09 a RN-12, RN-37, RN-38, RN-45 | RF-CLI-02, RF-CLI-04, RF-ADM-NOV-01 | [US-F03](../backlog/user-stories/US-F03.md) · [ADR-005](../architecture/adrs/ADR-005-categorias.md) · [ADR-011](../architecture/adrs/ADR-011-contagem-agrupada-de-produtos.md) | ListarCategoriasPort, GerirCategoriasPort · CategoriaRepositoryPort, ProdutoRepositoryPort.contar_*, AuditoriaPort, UnitOfWorkPort, RelogioPort · classificacao.subcategorias_equivalentes / subcategorias_ligadas_a_categoria | Categoria, Subcategoria (ligadas_ids), ligar/desligar, NomeCategoria, NomeSubcategoria, RegistroAuditoria | categorias, subcategorias, ligacoes_subcategorias (0003) | test_classificacao.py, test_entidades.py, test_taxonomia.py, test_casos_de_uso_categorias.py, test_repositorio_categorias_memoria.py, test_categorias_sql_erros.py, test_migracao_0001_congelada.py, test_api_categorias.py, test_api_fundacao.py (CSRF), TelaCategorias.test.tsx, categorias-admin.spec.ts · test_categorias_sql.py, test_migracao_e_semente.py, test_esquema_sem_divergencia.py (CI verde em 16/12/2026 com PostgreSQL (run 49742870221)) |
| F04 Busca e listagem | 1B | RN-12, RN-19, RN-22 a RN-27, RN-48 | RF-CLI-03, RF-CLI-04, RF-CLI-05, RF-CLI-09, RF-NAV-01 | [US-F04](../backlog/user-stories/US-F04.md) · [ADR-004](../architecture/adrs/ADR-004-catalogo-publico.md) (parâmetro `ordem`, seção 3) | BuscarCatalogoPort · CatalogoPublicoPort.buscar (FiltroCatalogo, OrdemCatalogo), CategoriaRepositoryPort, classificacao.subcategorias_equivalentes / subcategorias_ligadas_a_categoria | Produto, ProdutoPublico | produtos (ix_produtos_busca_trgm, dogmania_normalizar) | test_casos_de_uso_catalogo.py, test_adaptadores_memoria.py, test_catalogo_sql_compilado.py, test_api_catalogo.py, PaginaCatalogo.test.tsx, contato.test.ts, Cabecalho.test.tsx (busca), catalogo.spec.ts · test_catalogo_sql.py (CI verde em 16/12/2026 com PostgreSQL (run 49742870221)) |
| F05 Detalhe e relacionados | 1B | RN-17, RN-19, RN-27 a RN-30 | RF-CLI-05, RF-CLI-06, RF-NAV-01 | [US-F05](../backlog/user-stories/US-F05.md) · [ADR-004](../architecture/adrs/ADR-004-catalogo-publico.md) | ObterProdutoPublicoPort, ListarRelacionadosPort, ListarDestaquesPort · CatalogoPublicoPort.obter_a_venda, relacionados, destaques | Produto, ProdutoPublico | produtos (ix_produtos_vitrine) | test_casos_de_uso_catalogo.py, test_adaptadores_memoria.py, test_api_catalogo.py, PaginaProduto.test.tsx (cartão e página), catalogo.spec.ts · test_catalogo_sql.py (CI verde em 16/12/2026 com PostgreSQL (run 49742870221)) |
| F06 WhatsApp e rodapé | 1B | RN-31 a RN-35 | RF-CLI-07, RF-CLI-08 | [US-F06](../backlog/user-stories/US-F06.md) · [ADR-004](../architecture/adrs/ADR-004-catalogo-publico.md) | ObterDadosLojaPort | DadosLoja, HorarioFuncionamento · frontend: ProvedorLoja (uma solicitação por layout) | — | test_loja.py, test_api_fundacao.py (/api/loja), contato.test.ts, ProvedorLoja.test.tsx, rotasDiretas.test.tsx (contagem de /api/loja), PaginaProduto.test.tsx (cartão e página), Rodape.test.tsx, catalogo.spec.ts |
| F07 Login e autorização | 1A | RN-01 a RN-03, RN-39, RN-44 | RF-ADM-01 a 03, RF-COM-02, RF-COM-03, RNF-10 a 12, RNF-14, RNF-15 | [US-F07](../backlog/user-stories/US-F07.md) · [ADR-003](../architecture/adrs/ADR-003-acesso-administrativo.md) | EntrarPort, PedirRecuperacaoSenhaPort, RedefinirSenhaPort, GerirContasAdminPort · SessaoAdminPort, ContaAdminRepositoryPort, RecuperacaoSenhaRepositoryPort, HasherSenhaPort, LimitadorTentativasPort, NotificadorEmailPort | ContaAdmin, EmailConta, SenhaNova, AdminAutenticado, Papel | contas_admin, sessoes_admin, recuperacoes_senha (0002) | test_conta.py, test_casos_de_uso_acesso.py, test_adaptadores_acesso.py, test_cli_contas.py, test_configuracoes.py, test_api_sessao.py, test_api_fundacao.py (require_admin em todo o contrato), test_repositorios_acesso_sql.py, AreaAdmin.test.tsx, importarComRecarga.test.ts (painel sob demanda, RNF-05), cliente.test.ts, acesso-admin.spec.ts |
| F08 Lista admin | 2A | RN-18, RN-19, RN-36, RN-37, RN-44 | RF-ADM-02 a 05, RF-COM-04 | [US-F08](../backlog/user-stories/US-F08.md) · [ADR-007](../architecture/adrs/ADR-007-promocoes.md) | ListarProdutosAdminPort, ConsultaProdutosAdminPort (GET /api/admin/produtos; ConsultaProdutosAdminSql) | Produto, ListarProdutosAdmin · frontend: PainelAdmin, ListaProdutosAdmin, ItemProdutoAdmin, produtosAdminApi (lerFiltros, enderecoDosFiltros) | produtos | produtosAdminApi.test.ts, ListaProdutosAdmin.test.tsx, AreaAdmin.test.tsx (painel), painel-produtos.spec.ts (API simulada, axe), `test_casos_de_uso_lista_estoque_exclusao.py`, `test_api_lista_estoque_exclusao.py`, `test_lista_estoque_exclusao_sql.py` |
| F09 Cadastro | 2B | RN-04 a RN-09, RN-11, RN-13, RN-15, RN-37 | RF-ADM-06, RF-ADM-08, RNF-21 | [US-F09](../backlog/user-stories/US-F09.md) · [ADR-008](../architecture/adrs/ADR-008-cadastro-e-imagens.md) | GerirProdutosPort, ProdutoRepositoryPort, AuditoriaPort, UnitOfWorkPort | Produto, DadosProduto, Preco, Descricao, Selo, NomeProduto · frontend: FormularioProduto, TelaProdutoNovo, validacao, estadoFormulario, produtosApi (Idempotency-Key), desfecho | produtos (CHECKs) | test_valores.py (limites), validacao.test.ts, estadoFormulario.test.ts, produtosApi.test.ts, TelaProduto.test.tsx, produto-formulario.spec.ts, `test_casos_de_uso_produtos.py`, `test_api_produtos_admin.py`, `test_produtos_sql.py` |
| F10 Edição | 2B | RN-11, RN-16, RN-45 | RF-ADM-07, RF-ADM-08 | [US-F10](../backlog/user-stories/US-F10.md) · [ADR-008](../architecture/adrs/ADR-008-cadastro-e-imagens.md) | GerirProdutosPort, ProdutoRepositoryPort, AuditoriaPort | Produto (subcategoria_legada) · frontend: FormularioProduto, TelaProdutoEditar, ConfirmarSaida, estadoFormulario | produtos | estadoFormulario.test.ts, TelaProduto.test.tsx, produto-formulario.spec.ts, `test_casos_de_uso_produtos.py`, `test_api_produtos_admin.py`, `test_produtos_sql.py` |
| F11 Disponibilidade | 2A | RN-18 a RN-21, RN-37, RN-38 | RF-ADM-11, RF-COM-04 | [US-F11](../backlog/user-stories/US-F11.md) | GerirProdutosPort.alterar_disponibilidade, ProdutoRepositoryPort, AuditoriaPort (PUT .../disponibilidade) | GerirProdutos, Produto.alterar_disponibilidade, Disponibilidade · frontend: ItemProdutoAdmin, alterarDisponibilidade, acoes (desfechoDoErro, sucessoDisponibilidade) | produtos, registros_auditoria | test_entidades.py (transições), acoes.test.ts, produtosAdminApi.test.ts, ListaProdutosAdmin.test.tsx, painel-produtos.spec.ts, `test_casos_de_uso_lista_estoque_exclusao.py`, `test_api_lista_estoque_exclusao.py`, `test_lista_estoque_exclusao_sql.py` |
| F12 Exclusão | 2A | RN-17, RN-37, RN-38 | RF-ADM-12, RF-COM-04 | [US-F12](../backlog/user-stories/US-F12.md) | GerirProdutosPort.excluir, ProdutoRepositoryPort.remover, AuditoriaPort (DELETE /api/admin/produtos/{id}) | GerirProdutos, Produto · frontend: ConfirmarExclusaoProduto, excluirProduto, acoes | produtos, registros_auditoria | acoes.test.ts, produtosAdminApi.test.ts, ListaProdutosAdmin.test.tsx, painel-produtos.spec.ts, `test_casos_de_uso_lista_estoque_exclusao.py`, `test_api_lista_estoque_exclusao.py`, `test_lista_estoque_exclusao_sql.py` |
| F13 Imagem | 2B | RN-14 | RF-ADM-09, RF-ADM-10 | [US-F13](../backlog/user-stories/US-F13.md) · [ADR-008](../architecture/adrs/ADR-008-cadastro-e-imagens.md) · [ADR-013](../architecture/adrs/ADR-013-varias-fotos-por-produto.md) | EnviarImagemPort, ArmazenamentoImagemPort, ProcessadorImagemPort | ImagemProduto, validar_fotos (até 6), EnviarImagem (teto da loja, LimitadorTentativasSql) · frontend: CampoFotos, GaleriaProduto, imagem (tipo, tamanho, assinatura, prévia segura), produtosApi.enviarImagem | produtos (uma_imagem, imagens_extras da migração 0007) | test_valores.py (URL HTTPS), `test_fotos_do_produto.py`, `test_produtos_sql.py`, `test_limitador_sql.py`, PaginaProduto.test.tsx, catalogo.spec.ts, imagem.test.ts, scripts/verificar-cabecalhos.sh, [varredura ZAP](../backlog/varredura-zap-2026-12-18.md), produtosApi.test.ts, TelaProduto.test.tsx, produto-formulario.spec.ts, `test_imagens_adaptadores.py`, `test_api_produtos_admin.py` |
| F14 Auditoria | 2C | RN-38, RN-39, RN-44, RN-45 | RF-OPS-03, RF-ADM-NOV-02, RNF-27 | [US-F14](../backlog/user-stories/US-F14.md) · [ADR-009](../architecture/adrs/ADR-009-historico-e-expurgo.md) | AuditoriaPort, ConsultaAuditoriaPort, RelogioPort, ConsultarHistoricoPort, ExpurgarAuditoriaPort · GET /api/admin/auditoria | RegistroAuditoria, ConsultarHistorico, ExpurgarAuditoria, ConsultaAuditoriaSql, worker (Compose) · frontend: TelaHistorico, historicoApi (filtros no endereço, diferencas, formatarDataHora) | registros_auditoria (trigger da migração 0004) | historicoApi.test.ts, TelaHistorico.test.tsx, historico-alertas.spec.ts (API simulada) · test_repositorios_sql.py (mesma transação) · `test_casos_de_uso_auditoria.py`, `test_api_auditoria.py`, `test_auditoria_sql.py` |
| F15 Alertas | 3 | RN-39, RN-40, RN-44 | RF-OPS-01, RF-OPS-NOV-01, RNF-26, RNF-27, RNF-30 | [US-F15](../backlog/user-stories/US-F15.md) · [ADR-010](../architecture/adrs/ADR-010-alertas-backup-e-hospedagem.md) | ConsultarAlertasPort, VerificarSistemaPort, MonitoramentoRepositoryPort, SondaSitePort, EstadoLocalPort, NotificadorEmailPort, RelogioPort · GET /api/admin/alertas | Situacao, Evento, ConsultarAlertas, VerificarSistema, MonitoramentoSql, SondaSiteHttp, EstadoLocalEmArquivo, worker (Compose) · frontend: TelaAlertas, useAlertas, alertasApi (lerPainel) | situacoes_monitor, eventos_alerta, execucoes_backup (0005) | alertasApi.test.ts, TelaAlertas.test.tsx, historico-alertas.spec.ts (API simulada) · `test_monitoramento.py`, `test_estado_monitor.py`, `test_sonda_site.py`, `test_worker.py`, `test_configuracoes.py`, `test_api_alertas.py`, `test_monitoramento_sql.py` |
| F17 Erros e rotas | 1D | RN-26, RN-37, RN-48 | RF-CLI-09, RF-NAV-01, RF-COM-04, RNF-29 | [US-F17](../backlog/user-stories/US-F17.md) · [ADR-006](../architecture/adrs/ADR-006-navegacao-e-home.md) | — | frontend: useRecurso (atualizar, pendente), useAtualizacaoPeriodica, TelaComRecurso, EstadosDaTela, ErroApi.incerto, canalCatalogo, useMudancasCatalogo, filtrosCatalogo, PaginaCatalogo (INTERVALO_ATUALIZACAO_CATALOGO_MS) | — | TelaComRecurso.test.tsx, EstadosDaTela.test.tsx, useRecurso.test.tsx, useAtualizacaoPeriodica.test.tsx, PaginaCatalogo.test.tsx (atualização periódica), cliente.test.ts, canalCatalogo.test.ts, filtrosCatalogo.test.ts, rotasDiretas.test.tsx, Cabecalho.test.tsx (aviso entre abas), PaginaInicial.test.tsx (aviso entre abas), home-navegacao.spec.ts |
| F18 Saúde e operação | 3 | RN-40, RN-42, RN-43 | RF-OPS-04, RNF-22, RNF-24, RNF-25 | [ADR-010](../architecture/adrs/ADR-010-alertas-backup-e-hospedagem.md) · [ADR-012](../architecture/adrs/ADR-012-hospedagem-vercel.md) · [Vercel e backup na nuvem](../operacao/vercel.md) · [publicação](../operacao/publicacao.md) · [restauração](../operacao/restauracao.md) · [preços](../operacao/hospedagem-precos.md) | VerificarProntidaoPort | serviço backup (Compose, restic), migrar (desfazer) | execucoes_backup | test_api_fundacao.py (TestSaude), `test_migrar.py`, scripts/ensaio-restauracao.sh ([ensaio de 22/12/2026](../operacao/ensaios/2026-12-22.md)) |
| Política de privacidade | 4 | RN-01, RN-31, RN-34, RN-35, RN-44 | RNF-17, RNF-18, RNF-27, RNF-29, RF-NAV-01 | [US-L4](../backlog/user-stories/US-L4-politica-de-privacidade.md) (texto preliminar; pendências da loja) | ObterDadosLojaPort (rodapé) | frontend: PoliticaPrivacidade, Rodape | — | PoliticaPrivacidade.test.tsx, Rodape.test.tsx, politica-privacidade.spec.ts |

```mermaid
graph LR
  L0[Lote 0 — Fundação<br/>US-L0, ADR-002] --> Lote1
  L0 --> Lote2
  L0 --> Lote3
  subgraph Lote1
    F01; F02; F03; F04; F05; F06; F07; F17
  end
  subgraph Lote2
    F08; F09; F10; F11; F12; F13; F14
  end
  subgraph Lote3
    F15; F18
  end
  RN10[RN-10 Gestão de categorias] --> F03
  RN23[RN-23 Pesquisa] --> F04
  RN29[RN-29 Relacionados] --> F05
  RN35[RN-35 Dados da loja] --> F06
  RN12[RN-12 Classificação compartilhada] --> F03
  RN12 --> F04
  RN30[RN-30 Destaques] --> F05
  RN30 --> F01
  RN46[RN-46 Identidade visual] --> F01
  RN47[RN-47 Carrossel] --> F01
  RN24[RN-24 Categorias] --> F02
  RN26[RN-26 Combinação de filtros] --> F02
  RN26 --> F04
  RN48[RN-48 Ordenação e paginação] --> F04
  RFCOM04[RF-COM-04 Sincronizar abas] --> F17
  F03 --> UC03[ListarCategorias · GerirCategorias<br/>ADR-005] --> T03[test_casos_de_uso_categorias.py<br/>test_api_categorias.py<br/>TelaCategorias.test.tsx<br/>categorias-admin.spec.ts]
  F03 --> CL[classificacao.py<br/>ponto único das ligações] --> UC04
  F04 --> UC04[BuscarCatalogo<br/>ADR-004 ordem] --> T04[test_casos_de_uso_catalogo.py<br/>test_api_catalogo.py<br/>catalogo.spec.ts]
  F05 --> UC05[ObterProdutoPublico · ListarRelacionados · ListarDestaques] --> T04
  F06 --> UC06[ObterDadosLoja] --> T06[test_loja.py<br/>Rodape.test.tsx<br/>contato.test.ts]
  UC05 -->|GET /api/destaques| F01
  F01 --> T1D[ADR-006<br/>home-navegacao.spec.ts]
  F02 --> T1D
  F17 --> T1D
  UC03 -->|GET /api/categorias| F02
  T03 -.-> SQL[test_categorias_sql.py · test_catalogo_sql.py<br/>CI verde em 16/12/2026 com PostgreSQL (run 49742870221)]
  T04 -.-> SQL
  RN39[RN-39 Só admins] --> F07
  RN44[RN-44 Sessão de 2 h] --> F07
  F07 --> UC07[Entrar · Recuperar · Redefinir · GerirContas] --> T07[test_api_sessao.py<br/>test_casos_de_uso_acesso.py<br/>acesso-admin.spec.ts]
  RN17[RN-17 Exclusão definitiva] --> F12
  RN14[RN-14 Imagem] --> F13
  RN38[RN-38 Auditoria] --> F14
  RN40[RN-40 Alertas] --> F15
  RN40 --> F18
```
