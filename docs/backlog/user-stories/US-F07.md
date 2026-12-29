---
id: US-F07
title: "Login e autorização administrativa"
epic: "[[backlog]]"
type: user-story
status: implemented
priority: high
lote: "1A"
regras: ["RN-01", "RN-02", "RN-03", "RN-39", "RN-44"]
requisitos: ["RF-ADM-01", "RF-ADM-02", "RF-ADM-03", "RF-COM-02", "RF-COM-03", "RNF-10", "RNF-11", "RNF-12", "RNF-14", "RNF-15"]
tags: [seguranca, sessao, login]
ports: ["[[SessaoAdminPort]]", "[[ContaAdminRepositoryPort]]", "[[RecuperacaoSenhaRepositoryPort]]", "[[HasherSenhaPort]]", "[[LimitadorTentativasPort]]", "[[NotificadorEmailPort]]", "[[EntrarPort]]", "[[PedirRecuperacaoSenhaPort]]", "[[RedefinirSenhaPort]]", "[[GerirContasAdminPort]]"]
classes: ["[[ContaAdmin]]", "[[EmailConta]]", "[[SenhaNova]]", "[[AdminAutenticado]]", "[[Papel]]"]
tables: ["[[contas_admin]]", "[[sessoes_admin]]", "[[recuperacoes_senha]]"]
tests: ["[[test_conta.py]]", "[[test_casos_de_uso_acesso.py]]", "[[test_api_sessao.py]]", "[[test_repositorios_acesso_sql.py]]", "[[Login.test.tsx]]", "[[acesso-admin.spec.ts]]"]
---

# US-F07 — Login e autorização administrativa

**Como** administrador da Dogmania (conta ADMIN da loja ou SUPER_ADMIN do dono), **quero** entrar no painel com e-mail e senha e ter cada ação privada conferida no servidor, **para** que só contas ativas e autorizadas mexam no catálogo, sem que clientes precisem de conta (RN-01, RN-02, RN-39).

Decisões técnicas que as regras não fixam: [ADR-003](../../architecture/adrs/ADR-003-acesso-administrativo.md).

## Critérios de aceite (BDD em 4 dimensões)

### Caminho feliz
```gherkin
Cenário: Entrar com conta ativa
  Dado a conta ativa "loja@dogmania.com.br" com papel ADMIN
  Quando envio POST /api/admin/sessao com e-mail e senha corretos
  Então recebo 200 com conta_id, papel, csrf_token e expira_em = agora + 2 h
  E o cookie "dogmania_sessao" vem HttpOnly, SameSite=Strict, Path=/api/admin
  E o banco guarda só o hash SHA-256 do token

Cenário: E-mail com espaços e maiúsculas
  Quando entro com "  Loja@DogMania.com.br "
  Então a conta "loja@dogmania.com.br" é reconhecida

Cenário: Atividade renova a sessão (RN-44)
  Dado uma sessão criada às 12:00
  Quando faço uma requisição admin às 13:50
  Então a sessão passa a expirar às 15:50

Cenário: Sair
  Quando envio DELETE /api/admin/sessao com o X-CSRF-Token
  Então recebo 204, o cookie é apagado e o mesmo token passa a receber 401

Cenário: ADMIN e SUPER_ADMIN têm as mesmas permissões (RN-03)
  Dado uma sessão de cada papel
  Então as duas chegam a todas as rotas /api/admin

Cenário: Recuperar a senha
  Dado a conta ativa "dono@dogmania.com.br"
  Quando peço a recuperação para esse e-mail
  Então recebo 202 e um e-mail com link de uso único válido por 30 minutos
  Quando defino uma nova senha com o link
  Então recebo 204, entro com a nova senha e as sessões antigas da conta são encerradas
```

### Alternativo
```gherkin
Cenário: Painel aberto com sessão válida
  Dado uma sessão válida no navegador
  Quando abro /dogmania-painel
  Então vejo o painel com a conta identificada pelo papel ("Conta da loja" ou "Dono"), "Ver loja" e "Sair"

Cenário: Painel aberto sem sessão
  Quando abro /dogmania-painel sem sessão
  Então vejo a tela de login, que permite mostrar ou ocultar a senha

Cenário: Recuperação para e-mail desconhecido
  Quando peço a recuperação para "ninguem@exemplo.com"
  Então recebo o mesmo 202 e nenhum e-mail é enviado
```

### Exceção
```gherkin
Cenário: Credenciais recusadas não revelam a conta
  Quando entro com senha errada, com e-mail inexistente ou com conta inativa
  Então recebo 401 "credenciais_invalidas" com a mesma mensagem nos três casos

Cenário: Sessão expirada após 2 horas sem atividade (RN-44)
  Dado uma sessão sem uso há 2 horas
  Quando faço qualquer requisição admin
  Então recebo 401 e o painel volta ao login sem mostrar dados administrativos

Cenário: Conta desativada durante o uso (RNF-11)
  Dado uma sessão válida
  Quando a conta é desativada pela linha de comando
  Então a próxima requisição admin recebe 401

Cenário: Escrita sem CSRF
  Quando faço DELETE /api/admin/sessao sem X-CSRF-Token ou com um errado
  Então recebo 403 "csrf_invalido"

Cenário: Link de recuperação inválido, usado ou vencido
  Quando uso um link inventado, já usado ou com mais de 30 minutos
  Então recebo 400 "link_invalido"

Cenário: Senha nova fraca
  Quando defino uma senha com menos de 12 caracteres
  Então recebo 422 no campo "nova_senha" e o link continua válido

Cenário: Acesso direto a ação privada
  Quando chamo qualquer rota /api/admin sem sessão
  Então recebo 401 (o teste percorre o contrato inteiro)
```

### Caos
```gherkin
Cenário: Muitas tentativas do mesmo endereço (RF-COM-03)
  Dado 10 tentativas de login do mesmo IP em 5 minutos, aceitas ou não
  Quando faço a 11ª
  Então recebo 429 "muitas_tentativas" com Retry-After, sem conferir a senha
  E depois de 5 minutos volto a poder tentar

Cenário: Muitas falhas na mesma conta, de IPs diferentes
  Dado 10 falhas para o mesmo e-mail em 15 minutos
  Então novas tentativas para esse e-mail recebem 429 até a janela passar
  E o bloqueio vale igual para e-mail existente ou não (não revela a conta)

Cenário: Banco fora do ar ao validar a sessão
  Dado o banco indisponível
  Quando faço uma requisição admin com sessão
  Então recebo 503 "servico_indisponivel", não 401 (falha não parece senha errada)

Cenário: Banco fora do ar ao entrar
  Quando tento entrar com o banco indisponível
  Então recebo 503 "servico_indisponivel", não 401

Cenário: Provedor de e-mail falha na recuperação
  Quando o envio do e-mail falha
  Então a resposta continua 202 (não revela a conta) e a falha fica no log sem o token

Cenário: Dois pedidos de recuperação seguidos
  Quando peço a recuperação duas vezes
  Então só o link mais novo funciona
```

## Definition of Ready
- [x] Regras citadas existem em `docs/regras-de-negocio.md` (nada inventado; limites técnicos no ADR-003)
- [x] Rotas e esquemas já estão no contrato `docs/api/openapi-v0.json`; só acrescenta a resposta 503 documentada (ADR-003)
- [x] Portas usadas existem ou estão no ADR-003; `appsec-security` revisou autorização e entradas (STRIDE no ADR-003)

## Definition of Done
- [x] Testes escritos antes (vermelho) e agora verdes; sem regressão (inclui `test_repositorios_acesso_sql.py` no CI com Postgres)
- [x] `code-reviewer` sem apontamentos bloqueantes (1 apontamento corrigido: log de falha de infraestrutura sem rastro)
- [x] Rastreabilidade atualizada; checklist da função marcado em `plano-funcionalidades.md`
- [x] Laudo do `quality-auditor`

## Laudo (`quality-auditor`, 15/12/2026)

| Verificação | Resultado |
| --- | --- |
| Vermelho antes do código | Testes de domínio, casos de uso e API falharam por ausência das classes antes da implementação |
| Backend local | 223 passaram, 25 pulados (integração sem Postgres); casos de uso e domínio do F07 com 100% de cobertura; total 90% |
| `ruff`, `ruff format`, `mypy --strict` | Limpos |
| Contrato | Só acréscimos (503 e `Retry-After`), previstos no ADR-003; `openapi-v0.json` e `esquema.d.ts` regenerados |
| Frontend | 46 testes Vitest, lint, typecheck e build verdes |
| E2E (Chrome local) | 25 passaram em celular, tablet e computador, com axe WCAG A/AA sem violações; regressão do Lote 0 incluída |
| CI do commit `8a5d5f5` | Verde: backend com Postgres (integração), frontend, E2E, Gitleaks e Trivy |
| Fora deste lote | Envio de e-mail real depende do provedor (Lote 3); limpeza de sessões vencidas no `worker` |

## Painel fora dos buscadores (29/12/2026, pedido do Kenzo)

- `/dogmania-painel` e `/admin` respondem com `X-Robots-Tag: noindex, nofollow`, na Vercel (`vercel.json`) e no Caddy. Não usa `robots.txt`: ele impediria a leitura do aviso e exporia o endereço.
- Isso só evita a listagem; o acesso continua protegido pelo login. Teste: `frontend/orcamento/cabecalhos.test.ts`; em execução: `scripts/verificar-cabecalhos.sh`.
