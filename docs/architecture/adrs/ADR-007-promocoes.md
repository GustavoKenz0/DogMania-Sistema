---
id: ADR-007
title: Produtos em promoção (faixa da home, aba do painel e troca de estoque em chave)
type: adr
status: aprovado
date: 2026-12-17
roles: [tech-lead, product-design, appsec-security, mid-development, qa-sdet]
---

# ADR-007 — Produtos em promoção

**Status:** Aprovado. O Kenzo pediu a mudança e escolheu a regra em 17/12/2026. Fica pendente a revisão do `tech-lead` antes de fechar o Lote 2A.
**Papéis:** `tech-lead` (contrato), `product-design` (chave de estoque acessível), `mid-development`, `qa-sdet`

## 1. Contexto

O Kenzo pediu três coisas em 17/12/2026:

- uma faixa de produtos em promoção na home;
- uma aba de promoções no painel;
- a troca "À venda / Sem estoque" em forma de chave (switch).

O sistema não tinha o conceito de "produto em promoção". Existia só o selo, um texto livre de até 30 caracteres, que pela RN-13 não dá desconto.

## 2. Decisões

1. **Regra (RN-13a).** Um produto está em promoção quando o selo contém "promo", sem diferenciar maiúsculas e sem acento. Exemplos: "Promoção", "Promo de Natal", "PROMOÇÃO". Nada muda no cadastro: o admin só escreve o selo. Preço e desconto continuam como na RN-13.
2. **Contrato.** A mudança é aditiva e compatível; os clientes atuais não quebram.
   - `GET /api/produtos` ganha o parâmetro `promocao` (booleano, padrão `false`). Ele combina com a busca, os filtros e a ordem, e continua mostrando só os produtos À venda (RN-19).
   - `GET /api/admin/produtos` ganha o mesmo parâmetro `promocao`.
   - `ContagemProdutos` ganha o campo `promocao`, que conta os produtos dentro da busca atual.
3. **Implementação.**
   - No domínio, `selo_em_promocao()` faz a regra.
   - No PostgreSQL, a mesma regra é `dogmania_normalizar(coalesce(selo, '')) LIKE '%promo%'`, que reaproveita a função de busca já existente. Não há migração nova nem índice novo: o volume é pequeno e o filtro se soma ao de disponibilidade.
4. **Home.** A faixa "Promoções" aparece entre as novidades e as rotinas. Ela mostra até 4 produtos, de `GET /api/produtos?promocao=true&tamanho=4`, com um link para o catálogo filtrado (`/catalogo?promocao=1`). A faixa some quando não há produto em promoção ou quando a leitura falha, para a home não mostrar um erro por causa de uma seção opcional.
5. **Painel.**
   - A lista ganha a aba "Em promoção", ao lado de Todos, À venda e Sem estoque. A aba fica no endereço (`?promocao=1`).
   - A troca de estado vira uma chave com `role="switch"` e `aria-checked`. Ligada quer dizer À venda.
   - O nome acessível da chave é "Em estoque: {produto}", e o estado continua escrito em texto, não só indicado por cor (WCAG 1.4.1).
   - Enquanto a gravação está pendente, a chave fica travada e mostra "Salvando…".

## 3. Consequências

- O Lote 2A precisa implementar `promocao` no adaptador SQL de `GET /api/admin/produtos`, junto com a lista. O adaptador em memória e os testes já cobrem a regra. Feito na T-06 (20/12/2026): `ConsultaProdutosAdminSql`, com teste de paridade com o adaptador em memória.
- Para mudar a regra, por exemplo para um campo "em promoção" com o preço antigo, será preciso um novo ADR, com migração e mudança na RN-13.
