---
id: RTM
title: Grafo de rastreabilidade
type: traceability
status: lote-1a
date: 2026-12-15
---

# Grafo de rastreabilidade — Dogmania

Liga **Regra/Requisito ↔ Função ↔ Porta/Caso de uso ↔ Classe ↔ Tabela ↔ Testes**. O Lote 0 ([US-L0](../backlog/user-stories/US-L0-fundacao.md)) já ligou portas, classes e tabelas de cada função; os **testes** de cada função ficam com o lote dono (handoff 1 e 6 de `.agents/rules/agent_orchestration.md`). Uma função sem testes ligados não está concluída. Contrato e portas: [ADR-002](../architecture/adrs/ADR-002-contrato-v0-e-portas.md).

| Função | Lote | Regras | Requisitos funcionais | História | Portas | Classes | Tabelas | Testes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| L0 Fundação | 0 | RN-05 a RN-14, RN-18, RN-35, RN-38, RN-39 | RF-CLI-09, RF-OPS-04 | [US-L0](../backlog/user-stories/US-L0-fundacao.md) | todas (ADR-002) | domínio completo | migração 0001 | backend/tests, frontend/src/**/*.test.tsx, e2e |
| F01 Home e banners | 1D | RN-22, RN-30, RN-46, RN-47 | RF-CLI-01 | — | CatalogoPublicoPort.destaques | Produto | produtos | — |
| F02 Navegação | 1D | RN-24, RN-46 | RF-CLI-02, RF-NAV-01 | — | CategoriaRepositoryPort | Categoria | categorias | fundacao.spec.ts (rotas diretas) |
| F03 Categorias | 1C | RN-09 a RN-12 | RF-CLI-04, RF-ADM-NOV-01 | — | CategoriaRepositoryPort, ProdutoRepositoryPort.contar_*, AuditoriaPort | Categoria, Subcategoria, NomeCategoria, NomeSubcategoria | categorias, subcategorias | test_taxonomia.py, test_entidades.py (base) |
| F04 Busca e listagem | 1B | RN-22, RN-23, RN-26, RN-27, RN-48 | RF-CLI-03, RF-CLI-05 | — | CatalogoPublicoPort.buscar | Produto | produtos (ix_produtos_busca_trgm) | — |
| F05 Detalhe e relacionados | 1B | RN-19, RN-28, RN-29 | RF-CLI-06 | — | CatalogoPublicoPort.obter_a_venda, relacionados | Produto | produtos | — |
| F06 WhatsApp e rodapé | 1B | RN-31 a RN-35 | RF-CLI-07, RF-CLI-08 | — | ObterDadosLojaPort | DadosLoja | — | test_loja.py, test_api_fundacao.py (/api/loja) |
| F07 Login e autorização | 1A | RN-01 a RN-03, RN-39, RN-44 | RF-ADM-01 a 03, RF-COM-02, RF-COM-03, RNF-10 a 12, RNF-14, RNF-15 | [US-F07](../backlog/user-stories/US-F07.md) · [ADR-003](../architecture/adrs/ADR-003-acesso-administrativo.md) | EntrarPort, PedirRecuperacaoSenhaPort, RedefinirSenhaPort, GerirContasAdminPort · SessaoAdminPort, ContaAdminRepositoryPort, RecuperacaoSenhaRepositoryPort, HasherSenhaPort, LimitadorTentativasPort, NotificadorEmailPort | ContaAdmin, EmailConta, SenhaNova, AdminAutenticado, Papel | contas_admin, sessoes_admin, recuperacoes_senha (0002) | test_conta.py, test_casos_de_uso_acesso.py, test_adaptadores_acesso.py, test_cli_contas.py, test_configuracoes.py, test_api_sessao.py, test_api_fundacao.py (require_admin em todo o contrato), test_repositorios_acesso_sql.py, AreaAdmin.test.tsx, cliente.test.ts, acesso-admin.spec.ts |
| F08 Lista admin | 2A | RN-36, RN-37 | RF-ADM-04, RF-ADM-05 | — | ConsultaProdutosAdminPort | Produto | produtos | — |
| F09 Cadastro | 2B | RN-04 a RN-08, RN-13, RN-15 | RF-ADM-06, RF-ADM-08 | — | ProdutoRepositoryPort, AuditoriaPort, UnitOfWorkPort | Produto, DadosProduto, Preco, Descricao, Selo, NomeProduto | produtos (CHECKs) | test_valores.py (limites) |
| F10 Edição | 2B | RN-11, RN-16, RN-45 | RF-ADM-07 | — | ProdutoRepositoryPort, AuditoriaPort | Produto (subcategoria_legada) | produtos | — |
| F11 Disponibilidade | 2A | RN-18 a RN-21 | RF-ADM-11 | — | ProdutoRepositoryPort, AuditoriaPort | Produto.alterar_disponibilidade, Disponibilidade | produtos | test_entidades.py (transições) |
| F12 Exclusão | 2A | RN-17 | RF-ADM-12 | — | ProdutoRepositoryPort.remover, AuditoriaPort | Produto | produtos | — |
| F13 Imagem | 2B | RN-14 | RF-ADM-09, RF-ADM-10 | — | ArmazenamentoImagemPort | ImagemProduto | produtos (uma_imagem) | test_valores.py (URL HTTPS) |
| F14 Auditoria | 2C | RN-38 | RF-OPS-03, RF-ADM-NOV-02 | — | AuditoriaPort, ConsultaAuditoriaPort, RelogioPort | RegistroAuditoria | registros_auditoria | test_repositorios_sql.py (mesma transação) |
| F15 Alertas | 3 | RN-40 | RF-OPS-01, RF-OPS-NOV-01 | — | NotificadorEmailPort, RelogioPort | — | — (Lote 3) | — |
| F17 Erros e rotas | 1D | RN-37 | RF-CLI-09, RF-NAV-01, RF-COM-04 | — | — | useRecurso, TelaComRecurso (frontend) | — | TelaComRecurso.test.tsx, useRecurso.test.tsx, cliente.test.ts |
| F18 Saúde | 3 | RN-40, RN-42 | RF-OPS-04 | — | VerificarProntidaoPort | — | — | test_api_fundacao.py (TestSaude) |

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
  RN39[RN-39 Só admins] --> F07
  RN44[RN-44 Sessão de 2 h] --> F07
  F07 --> UC07[Entrar · Recuperar · Redefinir · GerirContas] --> T07[test_api_sessao.py<br/>test_casos_de_uso_acesso.py<br/>acesso-admin.spec.ts]
  RN17[RN-17 Exclusão definitiva] --> F12
  RN14[RN-14 Imagem] --> F13
  RN38[RN-38 Auditoria] --> F14
  RN40[RN-40 Alertas] --> F15
  RN40 --> F18
```
