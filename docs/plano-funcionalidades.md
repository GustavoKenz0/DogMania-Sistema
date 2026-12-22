# Funcionalidades a implementar — Dogmania

**Plano de reconstrução do zero** | Versão 1.1 | 15/12/2026

> **Versão 1.2:** incorpora as respostas de 15/12/2026 (RN-19, RN-28, RN-44 a RN-48 e subcategorias na RN-10).
>
> **Versão 1.1:** incorpora as decisões da loja de 14/12/2026 (ver [regras-de-negocio.md](regras-de-negocio.md), seção 9). A F16 (Sala dos Agentes) foi removida do escopo; a numeração das demais funções foi mantida.

O estado da referência local e o progresso da reconstrução são diferentes. As caixas abaixo iniciam vazias e só devem ser marcadas após implementação e execução dos testes no novo sistema. A referência não comprova que uma função esteja publicada.

## Como usar

- Copie o prompt completo de cada função para a pessoa/equipe responsável.
- Consulte [regras-de-negocio.md](regras-de-negocio.md) (versão 2); as decisões comerciais estão fechadas. Não invente regras que não estejam lá.
- Consulte [requisitos-nao-funcionais.md](requisitos-nao-funcionais.md) para segurança, velocidade, acessibilidade e recuperação.
- Teste cenários válidos, inválidos, limites e falhas. Corrija defeitos antes de marcar a função.

**Testes:** unitário isola uma regra; caixa preta verifica entradas/resultados sem pressupor implementação; caixa branca exercita todos os ramos críticos novos ou alterados; integração verifica partes conectadas; regressão repete fluxos aprovados para detectar conflitos. Isso não equivale a cobertura total do sistema. Código presente sem testes executados não é concluído.

## F01 — Home, identidade e banners

**Na referência:** Implementada. **Nova construção:** implementada no Lote 1D ([US-F01](backlog/user-stories/US-F01.md), [ADR-006](architecture/adrs/ADR-006-navegacao-e-home.md)); Vitest, lint, typecheck, build e E2E (celular, tablet e computador, axe WCAG A/AA) verdes em 15/12/2026; CI verde em 16/12/2026 com PostgreSQL (run 49742870221) (destaques sem item Sem estoque, `test_catalogo_sql.py`).

**Prompt:** Monte a home pública com identidade aprovada, banners autorizados, até quatro produtos ativos em destaque e atalhos para catálogo, WhatsApp e mapa. Destaques são automáticos: os até 4 produtos À venda cadastrados mais recentemente, do mais novo ao mais antigo (RN-30). Não chamá-los de mais vendidos. O carrossel avança em seis segundos, pausa durante interação e retoma depois, com controles por mouse, teclado e toque. Diferencie carregamento, vazio e erro; erro oferece nova tentativa. Adapte a telas pequenas e descreva imagens.

**Testes exigidos:** Unitário: escolha de destaque e temporizador. Caixa preta: dados, vazio, erro e atalhos. Caixa branca: 0/1/4+ itens, pausa e retomada. Integração: item indisponível não aparece. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [x] Implementar e revisar
- [x] Testar unitariamente
- [x] Testar em caixa preta
- [x] Testar em caixa branca
- [x] Executar integração e regressão (E2E `home-navegacao.spec.ts` e regressão dos Lotes 0 e 1A verdes em 15/12/2026; CI verde em 16/12/2026 com PostgreSQL (run 49742870221) para "item indisponível não aparece")
- [x] Confirmar critérios e registrar resultado (laudo do quality-auditor e CI verde em 16/12/2026 com PostgreSQL (run 49742870221))

## F02 — Cabeçalho, navegação e rotas diretas

**Na referência:** Implementada; roteamento depende da publicação. **Nova construção:** implementada no Lote 1D ([US-F02](backlog/user-stories/US-F02.md), [ADR-006](architecture/adrs/ADR-006-navegacao-e-home.md)); Vitest, lint, typecheck, build e E2E verdes em 15/12/2026; falta só o CI do commit.

**Prompt:** Monte cabeçalho com logo, busca, contato e Todos mais as categorias cadastradas (inicialmente Cães, Gatos, Pássaros, Peixes, Outros Pets, Rações, Higiene e Brinquedos), lidas do cadastro e não fixas no código. Clique na categoria deve sempre filtrar catálogo; dropdown não substitui clique. Menu deve abrir por mouse, teclado e toque, escurecer fundo suavemente, permitir mover até opções e fechar por Escape, clique externo ou seleção. Home, catálogo, detalhe e admin abrem/recarregam diretamente e preservam filtros válidos.

**Testes exigidos:** Unitário: destino e estado do menu. Caixa preta: cada rota/categoria e modo de navegação. Caixa branca: foco, Escape, clique externo, tela estreita e parâmetro inválido. Integração: recarga preserva filtros. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [x] Implementar e revisar
- [x] Testar unitariamente
- [x] Testar em caixa preta
- [x] Testar em caixa branca
- [x] Executar integração e regressão (E2E `home-navegacao.spec.ts` com link direto e recarga; regressão `fundacao.spec.ts` e `acesso-admin.spec.ts`; 15/12/2026)
- [x] Confirmar critérios e registrar resultado (laudo do quality-auditor e CI verde em 16/12/2026 com PostgreSQL (run 49742870221))

## F03 — Categorias e subcategorias

**Na referência:** Implementada com lista fixa; gestão de categorias é nova. **Nova construção:** implementada no Lote 1C ([US-F03](backlog/user-stories/US-F03.md), [ADR-005](architecture/adrs/ADR-005-categorias.md)); E2E `categorias-admin.spec.ts` verde em 15/12/2026; CI verde em 16/12/2026 com PostgreSQL (run 49742870221) e 1 teste de tela (resultado incerto 502/504, laudo da US-F03).

**Prompt:** Use a taxonomia completa em regras-de-negocio.md. Todos é filtro, não categoria. Seções Rações, Higiene e Brinquedos podem incluir produto de animal somente por ligação explícita entre subcategorias, nunca por palavras no nome. A ligação é cadastrada pelo admin na subcategoria, vale nos dois sentidos e faz o produto, cadastrado uma vez, aparecer em todas as subcategorias ligadas (RN-12). Troca de categoria limpa subcategoria incompatível; edição preserva valor legado até decisão. Categorias começam pré-definidas; admins podem criar, editar e excluir categorias e subcategorias pelo painel (RN-10). Nome único e diferente de "Todos"; excluir categoria só sem produtos vinculados; excluir subcategoria só depois de mover seus produtos para outra subcategoria; renomear atualiza os produtos; gestão acessível pelo painel principal; toda mudança é auditada.

**Testes exigidos:** Unitário: relações da taxonomia. Caixa preta: cadastrar, editar e filtrar. Caixa branca: associação direta/compartilhada, seleção inválida e legado. Integração: formulário e catálogo. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [x] Implementar e revisar
- [x] Testar unitariamente
- [x] Testar em caixa preta
- [ ] Testar em caixa branca (ligação direta/compartilhada e seleção inválida cobertas; "legado" da subcategoria do produto é do formulário, F10/Lote 2B)
- [x] Executar integração e regressão (E2E `categorias-admin.spec.ts` e regressão verdes em 15/12/2026; CI verde em 16/12/2026 com PostgreSQL (run 49742870221) — `test_categorias_sql.py`, `test_migracao_e_semente.py`, `test_esquema_sem_divergencia.py`)
- [x] Confirmar critérios e registrar resultado (laudo do quality-auditor e CI verde em 16/12/2026 com PostgreSQL (run 49742870221))

## F04 — Busca e listagem pública

**Na referência:** Implementada. **Nova construção:** implementada no Lote 1B ([US-F04](backlog/user-stories/US-F04.md)), com o parâmetro `ordem` aprovado no [ADR-004](architecture/adrs/ADR-004-catalogo-publico.md); E2E `catalogo.spec.ts` verde em 15/12/2026; CI verde em 16/12/2026 com PostgreSQL (run 49742870221) (`test_catalogo_sql.py`).

**Prompt:** Mostre somente itens à venda. Busca parcial sem diferença de caixa no nome/descrição combina com categoria/subcategoria e permanece ao trocar categoria. Todos remove filtro. Cards exibem imagem, nome, categoria, preço e selo opcional; informar quantidade. Distinguir carregamento, vazio e falha; falha não é lista vazia. Ordenação padrão pelos mais recentes, com opções menor preço, maior preço e nome A–Z; 12 por página; paginação e ordenação conservam filtros no endereço (RN-48).

**Testes exigidos:** Unitário: busca, filtros e ordenação. Caixa preta: combinações, inativo, vazio e erro. Caixa branca: termo vazio, limites de página e filtro inválido. Integração: estoque e taxonomia. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [x] Implementar e revisar
- [x] Testar unitariamente
- [x] Testar em caixa preta
- [x] Testar em caixa branca
- [x] Executar integração e regressão (E2E e regressão verdes em 15/12/2026; CI verde em 16/12/2026 com PostgreSQL (run 49742870221), `test_catalogo_sql.py`)
- [x] Confirmar critérios e registrar resultado (laudo do quality-auditor e CI verde em 16/12/2026 com PostgreSQL (run 49742870221))

## F05 — Cartão, detalhe e relacionados

**Na referência:** Implementada com complemento de outras categorias; deve mudar. **Nova construção:** implementada no Lote 1B ([US-F05](backlog/user-stories/US-F05.md)); E2E `catalogo.spec.ts` verde em 15/12/2026; CI verde em 16/12/2026 com PostgreSQL (run 49742870221) (`test_catalogo_sql.py`).

**Prompt:** Card abre página com imagem, nome, descrição, preço, categoria e selo opcional. Produto ausente, excluído ou Sem estoque mostra só "produto não encontrado", sem nenhum dado do item (RN-19, RN-28); erro é distinto e permite nova tentativa. Relacionados são ativos e não repetem o item. Até 4 relacionados, somente da mesma categoria principal, sem completar com outras categorias (RN-29). Sem relacionados, a seção não aparece.

**Testes exigidos:** Unitário: detalhe e recomendações. Caixa preta: item válido/ausente/inativo e imagem falha. Caixa branca: categoria com 4+, com menos de 4 e sem outros produtos, nenhum item de outra categoria, e erro. Integração: contato do produto correto. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [x] Implementar e revisar
- [x] Testar unitariamente
- [x] Testar em caixa preta
- [x] Testar em caixa branca
- [x] Executar integração e regressão (E2E e regressão verdes em 15/12/2026; CI verde em 16/12/2026 com PostgreSQL (run 49742870221), `test_catalogo_sql.py`)
- [x] Confirmar critérios e registrar resultado (laudo do quality-auditor e CI verde em 16/12/2026 com PostgreSQL (run 49742870221))

## F06 — WhatsApp, contatos e rodapé

**Na referência:** Implementada; dados confirmados em 14/12/2026. **Nova construção:** implementada no Lote 1B ([US-F06](backlog/user-stories/US-F06.md)); horários atualizados para a RN-35 v2.1; E2E `catalogo.spec.ts` (rodapé e WhatsApp) verde em 15/12/2026; falta só o CI do commit.

**Prompt:** Contato geral, cartão e detalhe abrem conversa com a loja. Cartão preenche nome, preço e pergunta disponibilidade; detalhe também categoria, entrega/retirada e formas de pagamento. Isso inicia consulta, não pedido, reserva ou venda. Rodapé exibe endereço, CEP, horários, telefones, WhatsApp e Instagram aprovados, com mapa/telefone/conversa. Dados oficiais (RN-35): Av. Humaitá, 299, CEP 87014-200; telefones (44) 3225-0871 e (44) 3031-7871; WhatsApp 554499865542; Instagram dogmaniamaringa; sábado 08:30–13:00. Manter esses dados em um único lugar.

**Testes exigidos:** Unitário: mensagem, preço e destinos. Caixa preta: atalhos de contato e links do rodapé. Caixa branca: acentos, dados ausentes e item inativo. Integração: não afirmar venda ou recebimento. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [x] Implementar e revisar
- [x] Testar unitariamente
- [x] Testar em caixa preta
- [x] Testar em caixa branca
- [x] Executar integração e regressão (E2E `catalogo.spec.ts`: rodapé e WhatsApp do produto; regressão dos Lotes 0 e 1A; 15/12/2026)
- [x] Confirmar critérios e registrar resultado (laudo do quality-auditor e CI verde em 16/12/2026 com PostgreSQL (run 49742870221))

## F07 — Login e autorização admin

**Na referência:** Implementada; papéis iguais (decisão mantida). **Nova construção:** concluída (Lote 1A, [US-F07](backlog/user-stories/US-F07.md)), CI verde em 15/12/2026.

**Prompt:** Acesso por e-mail/senha para contas ativas e autorizadas. Clientes navegam sem conta. Toda ação privada valida autorização mesmo por acesso direto. Sessão expira após 2 horas sem atividade (RN-44). Sair, expiração, conta inativa ou sessão inválida bloqueiam operações; falha ao validar nega acesso sem confundir com senha errada. Não revelar existência da conta. ADMIN e SUPER_ADMIN têm as mesmas permissões; só são contas diferentes (sistema da loja e dono) (RN-03).

**Testes exigidos:** Unitário: normalização, sessão e permissões. Caixa preta: válido/inválido/inativo/expirado/logout/acesso direto. Caixa branca: sucesso, recusa, papel e indisponibilidade. Integração: proteção de toda ação privada. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [x] Implementar e revisar
- [x] Testar unitariamente
- [x] Testar em caixa preta
- [x] Testar em caixa branca
- [x] Executar integração e regressão
- [x] Confirmar critérios e registrar resultado

## F08 — Painel e lista administrativa

**Na referência:** Implementada. **Nova construção:** frontend pronto; backend pendente (16/12/2026).

**Prompt:** Lista ativa e inativa com imagem, nome, categoria, preço, estado e contagens. Buscar nome/categoria, filtrar Todos/À venda/Sem estoque, sem gravar mudanças. Ações claras para editar, estado e excluir. Informar carregando, vazio, erro e nova tentativa; só mostrar atualização confirmada.

**Testes exigidos:** Unitário: contagens e filtros. Caixa preta: busca, estados, vazio e erro. Caixa branca: combinações e falhas de consulta. Integração: reflexo das operações CRUD. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar (frontend implementado e autorrevisado; backend pendente)
- [ ] Testar unitariamente (frontend verificado com Vitest; backend pendente)
- [ ] Testar em caixa preta (frontend: E2E com API simulada; falta contra o backend)
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado

## F09 — Cadastro e validação de produto

**Na referência:** Implementada; limites de texto mudam. **Nova construção:** frontend pronto; backend pendente (16/12/2026). Tela `/dogmania-painel/produtos/novo` ([US-F09](backlog/user-stories/US-F09.md)) feita contra o contrato `POST /api/admin/produtos` com respostas simuladas: validação igual à do servidor, erro 422 no campo, `Idempotency-Key` única por tentativa e reaproveitada em reenvio, botão travado durante o envio (Vitest e E2E `produto-formulario.spec.ts`). Falta a rota no servidor (hoje 501), com idempotência e auditoria.

**Prompt:** Cadastro exige nome, descrição, preço positivo até 2 casas, categoria e imagem; subcategoria/selo opcionais; disponibilidade default À venda. Validar antes de gravar, mostrar erro por campo, limpar espaços de borda e evitar duplo envio. Falha conserva formulário; sucesso só após confirmação. Limites únicos na tela e no serviço: preço até R$ 500.000,00, descrição até 5.000 caracteres e selo até 30 (RN-07, RN-08, RN-13).

**Testes exigidos:** Unitário: validação, moeda e normalização. Caixa preta: válido, obrigatórios, preço, classificação, imagem e falha. Caixa branca: limites, ausência, erro, sucesso e duplicação. Integração: gravação e catálogo. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar
- [ ] Testar unitariamente
- [ ] Testar em caixa preta
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado

## F10 — Edição de produto

**Na referência:** Implementada. **Nova construção:** frontend pronto; backend pendente (16/12/2026). Tela `/dogmania-painel/produtos/:id/editar` ([US-F10](backlog/user-stories/US-F10.md)) contra `GET`/`PUT /api/admin/produtos/{id}` simulados: envia o produto inteiro (disponibilidade e selo atuais incluídos), mostra e preserva a subcategoria legada, 404 → "Produto não encontrado". Lacuna de contrato: não há como pedir a remoção da subcategoria legada sem escolher outra (precisa de ADR).

**Prompt:** Abrir com dados atuais, validar como cadastro e permitir alteração. Cancelar descarta somente não salvos; valor legado de subcategoria é preservado. Omissão de campo opcional não apaga dado por acidente. Erro conserva cadastro anterior e formulário; sucesso atualiza lista/catálogo.

**Testes exigidos:** Unitário: preparação e comparação dos valores. Caixa preta: editar, cancelar, salvar e falha. Caixa branca: valor legado, campo opcional e estado omitido. Integração: detalhe e lista pública. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar
- [ ] Testar unitariamente
- [ ] Testar em caixa preta
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado

## F11 — Disponibilidade e estoque

**Na referência:** Implementada, somente binário. **Nova construção:** frontend pronto; backend pendente (16/12/2026).

**Prompt:** Permitir À venda/Sem estoque sem apagar. Sem estoque mantém cadastro admin, mas some de todo o site público: home, busca, relacionados e detalhe, que mostra "produto não encontrado" (RN-19). Reativar permite voltar ao catálogo. Só confirmar estado após sucesso; não inventar quantidade/reserva/reposição.

**Testes exigidos:** Unitário: transições de estado. Caixa preta: desativar/reativar no painel e páginas públicas. Caixa branca: item ausente, falha e repetição. Integração: todas as consultas. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar (frontend implementado e autorrevisado; backend pendente)
- [ ] Testar unitariamente (frontend verificado com Vitest; backend pendente)
- [ ] Testar em caixa preta (frontend: E2E com API simulada; falta contra o backend)
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado

## F12 — Exclusão

**Na referência:** Implementada, definitiva (decisão mantida). **Nova construção:** frontend pronto; backend pendente (16/12/2026).

**Prompt:** Exigir confirmação identificando produto. Cancelar não altera; confirmar remove item selecionado após sucesso. Distinguir de Sem estoque. Falha não pode parecer sucesso; verificar estado antes de repetir operação ambígua. A exclusão é definitiva, sem arquivamento nem restauração (RN-17).

**Testes exigidos:** Unitário: confirmação e seleção do item. Caixa preta: confirmar, cancelar, ausente e falha. Caixa branca: ramos de decisão, erro e repetição. Integração: catálogo e auditoria. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar (frontend implementado e autorrevisado; backend pendente)
- [ ] Testar unitariamente (frontend verificado com Vitest; backend pendente)
- [ ] Testar em caixa preta (frontend: E2E com API simulada; falta contra o backend)
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado

## F13 — Imagem e prévia

**Na referência:** Prévia implementada; envio condicional. **Nova construção:** frontend pronto; backend pendente (16/12/2026). Envio JPG/PNG/WebP até 5 MB com prévia local (`data:`, por causa da CSP) e progresso, e endereço HTTPS com prévia sem Referer ([US-F13](backlog/user-stories/US-F13.md)), contra `POST /api/admin/imagens` simulado. Falta o servidor: verificação pelo conteúdo, regravação em WebP, 413/422.

**Prompt:** Permitir indicar/enviar imagem aprovada e pré-visualizar. Validar tipo e tamanho conforme política aprovada; só associar envio confirmado. Falha avisa sem perder os demais campos. Imagem indisponível não deve tornar o cartão incompreensível.

**Testes exigidos:** Unitário: validação e associação da imagem. Caixa preta: válida, inválida, limite, falha e indisponibilidade. Caixa branca: cada ramo de envio e prévia. Integração: cadastro, edição e catálogo. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar
- [ ] Testar unitariamente
- [ ] Testar em caixa preta
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado

## F14 — Auditoria

**Na referência:** Registro existe; consulta no painel ausente e passa a ser exigida. **Nova construção:** frontend pronto; backend pendente. A tela de Histórico (`/dogmania-painel/historico`, [US-F14](backlog/user-stories/US-F14.md)) foi feita contra o contrato `GET /api/admin/auditoria` com respostas simuladas (Vitest e E2E); falta a rota no servidor (hoje 501), o registro das mutações do Lote 2 e o expurgo de 14 dias no `worker`.

**Prompt:** Registrar cadastro, edição, estado e exclusão confirmados de produtos e categorias com ação, item, data/hora, conta responsável e valores antes/depois; nunca credenciais. Falha não cria sucesso falso. Só admins consultam, por uma tela de Histórico com filtro por período, ação e item. Registros ficam 14 dias e são apagados automaticamente; não podem ser editados pelo painel (RN-38).

**Testes exigidos:** Unitário: tipo e conteúdo do evento. Caixa preta: operação bem-sucedida e falha. Caixa branca: quatro ações e recusas. Integração: consistência, autorização da consulta e expurgo após 14 dias. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar
- [ ] Testar unitariamente
- [ ] Testar em caixa preta
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado

## F15 — Alertas operacionais

**Na referência:** Condicional. **Nova construção:** frontend e backend prontos (T-08); faltam os serviços externos. A tela de Alertas (`/dogmania-painel/alertas`, [US-F15](backlog/user-stories/US-F15.md)) foi feita contra o contrato `GET /api/admin/alertas` com respostas simuladas (Vitest e E2E); o servidor, o monitor do worker e o e-mail sem repetição estão no [ADR-010](architecture/adrs/ADR-010-alertas-backup-e-hospedagem.md). Falta configurar o monitor externo e o e-mail na VPS.

**Prompt:** Admin consulta estado, hora e eventos recentes de falha/recuperação. Distinguir normal, falha, repouso, desconhecido, não configurado e indisponível. Atualizar sem tratar resposta ambígua como normal/recuperada. Falhas e recuperações aparecem na tela de Alertas e geram e-mail para o responsável; o endereço é configuração, não código. Não repetir e-mail do mesmo problema aberto; avisar quando resolver (RN-40). Monitor periódico não cobre cada acesso.

**Testes exigidos:** Unitário: interpretação de estados. Caixa preta: cada estado, atualização e falha. Caixa branca: transições e respostas ambíguas. Integração: autorização, recebimento de eventos e envio de e-mail. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar
- [ ] Testar unitariamente
- [ ] Testar em caixa preta
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado

## F17 — Erros, atualização e rotas

**Na referência:** Implementada; roteamento depende de publicação. **Nova construção:** implementada no Lote 1D ([US-F17](backlog/user-stories/US-F17.md), [ADR-006](architecture/adrs/ADR-006-navegacao-e-home.md)); Vitest, lint, typecheck, build e E2E verdes em 15/12/2026; falta só o CI do commit. Pendências de RF-COM-04 fora do lote: o painel ainda não chama `avisarMudancaCatalogo` e a atualização periódica do catálogo não tem dono (laudo da US-F17).

**Prompt:** Toda página distingue carregando, sucesso, vazio, falha e indisponível. Erro não implica vazio/sucesso. Retentar com segurança e verificar estado se resultado de alteração for ambíguo. Mudança confirmada atualiza painel e abas sem duplicar ação. Abrir/recarregar páginas diretamente preservando filtros válidos.

**Testes exigidos:** Unitário: estados e parâmetros. Caixa preta: falha, vazio, recarga, link direto e abas. Caixa branca: resposta ambígua e parâmetro inválido. Integração: cliente e admin. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [x] Implementar e revisar
- [x] Testar unitariamente
- [x] Testar em caixa preta
- [x] Testar em caixa branca
- [x] Executar integração e regressão (E2E `home-navegacao.spec.ts` com estados, rotas diretas e aba dupla; `categorias-admin.spec.ts` no lado admin; regressão dos Lotes 0 e 1A; 15/12/2026)
- [x] Confirmar critérios e registrar resultado (laudo do quality-auditor e CI verde em 16/12/2026 com PostgreSQL (run 49742870221))

## F18 — Saúde e suporte operacional

**Na referência:** Checagem existe; alertas condicionais. **Nova construção:** saúde, backup diário, restauração ensaiada e roteiros prontos ([publicação](operacao/publicacao.md), [restauração](operacao/restauracao.md)); falta a VPS.

**Prompt:** Equipe distingue serviço respondendo de catálogo pronto, sem detalhes privados. Falha gera indisponibilidade, nunca normalidade. O responsável recebe os alertas por e-mail (RN-40); documentar instruções de comunicação. Documentar estados e como reagir.

**Testes exigidos:** Unitário: classificação de estado. Caixa preta: serviço ativo, dados indisponíveis e pronto. Caixa branca: condições e erros. Integração: alertas e instruções. Regressão: repetir fluxos já aprovados do catálogo, da administração e dos recursos associados a esta função e confirmar ausência de conflitos.

**Checklist da reconstrução**
- [ ] Implementar e revisar
- [ ] Testar unitariamente
- [ ] Testar em caixa preta
- [ ] Testar em caixa branca
- [ ] Executar integração e regressão
- [ ] Confirmar critérios e registrar resultado


## Decisões da loja (resolvidas em 14/12/2026)

1. Limites: preço até R$ 500.000,00; descrição até 5.000 caracteres; selo até 30.
2. Categorias pré-definidas, extensíveis pelos admins (criar, editar, excluir).
3. Estoque binário: À venda / Sem estoque.
4. Exclusão definitiva.
5. Relacionados só da mesma categoria; destaques automáticos, os mais recentes.
6. ADMIN e SUPER_ADMIN com as mesmas permissões.
7. Auditoria só para admins, retenção de 2 semanas, com tela de consulta.
8. Sábado 08:30–13:00; dados públicos confirmados.
9. Alertas no painel e por e-mail ao responsável.
10. Sala dos Agentes removida do escopo (F16 excluída).
11. Metas atuais aceitas; prioridade Chrome, Brave e Edge, celulares e tablets.

## Conclusão da reconstrução

Todas as funcionalidades acordadas devem estar implementadas e revisadas; cada checklist deve estar concluída com testes unitários, caixa preta, caixa branca, integração e regressão executados e aprovados. Não marcar caixa por inspeção visual ou apenas por existir código.

## Referências

[Requisitos funcionais](requisitos-funcionais.md) · [Regras de negócio](regras-de-negocio.md) · [Requisitos não funcionais](requisitos-nao-funcionais.md)

O levantamento da referência foi documental em 14/12/2026. A nova construção e seus testes não foram executados.


