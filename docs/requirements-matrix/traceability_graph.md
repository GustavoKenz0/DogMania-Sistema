---
id: RTM
title: Grafo de rastreabilidade
type: traceability
status: inicial
date: 2026-12-15
---

# Grafo de rastreabilidade — Dogmania

Liga **Regra/Requisito ↔ Função ↔ Porta/Caso de uso ↔ Classe ↔ Tabela ↔ Testes**. Nesta versão inicial só existem as ligações entre funções e regras; cada lote completa portas, classes, tabelas e testes da sua função (handoff 1 e 6 de `.agents/rules/agent_orchestration.md`). Uma função sem testes ligados não está concluída.

| Função | Lote | Regras | Requisitos funcionais | História | Portas | Classes | Tabelas | Testes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F01 Home e banners | 1D | RN-22, RN-30, RN-46, RN-47 | RF-CLI-01 | — | — | — | — | — |
| F02 Navegação | 1D | RN-24, RN-46 | RF-CLI-02, RF-NAV-01 | — | — | — | — | — |
| F03 Categorias | 1C | RN-09 a RN-12 | RF-CLI-04, RF-ADM-NOV-01 | — | — | — | — | — |
| F04 Busca e listagem | 1B | RN-22, RN-23, RN-26, RN-27, RN-48 | RF-CLI-03, RF-CLI-05 | — | — | — | — | — |
| F05 Detalhe e relacionados | 1B | RN-19, RN-28, RN-29 | RF-CLI-06 | — | — | — | — | — |
| F06 WhatsApp e rodapé | 1B | RN-31 a RN-35 | RF-CLI-07, RF-CLI-08 | — | — | — | — | — |
| F07 Login e autorização | 1A | RN-02, RN-03, RN-39, RN-44 | RF-ADM-01 a 03, RF-COM-02, RF-COM-03 | — | — | — | — | — |
| F08 Lista admin | 2A | RN-36, RN-37 | RF-ADM-04, RF-ADM-05 | — | — | — | — | — |
| F09 Cadastro | 2B | RN-04 a RN-08, RN-13, RN-15 | RF-ADM-06, RF-ADM-08 | — | — | — | — | — |
| F10 Edição | 2B | RN-11, RN-16, RN-45 | RF-ADM-07 | — | — | — | — | — |
| F11 Disponibilidade | 2A | RN-18 a RN-21 | RF-ADM-11 | — | — | — | — | — |
| F12 Exclusão | 2A | RN-17 | RF-ADM-12 | — | — | — | — | — |
| F13 Imagem | 2B | RN-14 | RF-ADM-09, RF-ADM-10 | — | — | — | — | — |
| F14 Auditoria | 2C | RN-38 | RF-OPS-03, RF-ADM-NOV-02 | — | — | — | — | — |
| F15 Alertas | 3 | RN-40 | RF-OPS-01, RF-OPS-NOV-01 | — | — | — | — | — |
| F17 Erros e rotas | 1D | RN-37 | RF-CLI-09, RF-NAV-01, RF-COM-04 | — | — | — | — | — |
| F18 Saúde | 3 | RN-40, RN-42 | RF-OPS-04 | — | — | — | — | — |

```mermaid
graph LR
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
  RN17[RN-17 Exclusão definitiva] --> F12
  RN14[RN-14 Imagem] --> F13
  RN38[RN-38 Auditoria] --> F14
  RN40[RN-40 Alertas] --> F15
  RN40 --> F18
```
