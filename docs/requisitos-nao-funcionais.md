# Requisitos não funcionais — Dogmania

**Versão:** 3 — visão independente de implementação  
**Data:** 15/12/2026  
**Objetivo:** registrar como a Dogmania deve se comportar, partindo do princípio de que a solução ainda será planejada e construída.

Este documento descreve qualidades esperadas do sistema, sem escolher linguagens, ferramentas, serviços ou formas de implementação. Os critérios numéricos são metas iniciais para orientar o planejamento; a responsável pela loja deve confirmá-los antes de tratá-los como compromisso de lançamento.

## Premissas de planejamento

- Clientes devem conseguir consultar o catálogo e iniciar contato com a loja sem criar conta.
- A área de administração é de uso restrito às pessoas autorizadas pela loja.
- Para dimensionar as primeiras metas, considera-se inicialmente um catálogo de até 1.000 produtos ativos e até 50 pessoas usando o sistema ao mesmo tempo. Se a expectativa real for diferente, revisar os critérios de capacidade.
- A disponibilidade e os prazos de recuperação abaixo são objetivos desejados, não garantias de qualquer hospedagem.

## 1. Facilidade de uso

### RNF-01 — Uso sem treinamento pelo cliente
O cliente deve conseguir navegar pelo catálogo, localizar um produto, entender suas informações principais e iniciar contato com a loja sem precisar de ajuda externa.

**Critério de aceitação:** em uma avaliação com pessoas que não conhecem o sistema, pelo menos 9 de cada 10 participantes devem conseguir concluir essas tarefas sem auxílio.

### RNF-02 — Administração compreensível
A área administrativa deve usar nomes claros, orientar o preenchimento e explicar o resultado de cada ação. Criar, editar, ativar, desativar e excluir um produto devem ser tarefas distinguíveis.

**Critério de aceitação:** uma pessoa autorizada que não tenha familiaridade com sistemas deve conseguir cadastrar e editar um produto seguindo somente as instruções apresentadas na própria página.

### RNF-03 — Prevenção de erros
Ações que possam remover ou alterar informações importantes devem ser claramente identificadas. O sistema deve pedir confirmação antes de exclusões e permitir corrigir campos inválidos antes de concluir o salvamento.

**Critério de aceitação:** uma entrada inválida ou uma exclusão cancelada não pode substituir nem apagar os dados corretos já existentes.

### RNF-04 — Retorno claro das ações
Após cada ação, o sistema deve informar se ela foi concluída, se falhou ou se ainda está em andamento, usando linguagem simples e indicando o que a pessoa pode fazer em seguida.

**Critério de aceitação:** a pessoa não deve precisar repetir uma ação por não saber se ela foi salva; erros devem orientar uma nova tentativa sem revelar informações privadas.

## 2. Velocidade e capacidade

### RNF-05 — Carregamento das páginas
Em condições normais de conexão, as páginas principais devem ficar utilizáveis em até 3 segundos em pelo menos 95% dos acessos. O tempo é contado desde o pedido de abertura da página até que seu conteúdo principal esteja visível, os controles principais respondam e não haja bloqueio de carregamento.

**Critério de aceitação:** medir a página inicial, o catálogo, a página de um produto e o acesso à área administrativa em rede doméstica e móvel comum. A medida não deve contar uma tela vazia como página utilizável.

### RNF-06 — Busca e navegação no catálogo
Busca, seleção de categoria, filtros e ordenação devem apresentar resultados em até 2 segundos em pelo menos 95% das interações, para o volume inicial de até 1.000 produtos ativos.

### RNF-07 — Ações administrativas
Salvamento e atualização de produtos devem apresentar confirmação em até 3 segundos em pelo menos 95% das ações, quando os serviços necessários estiverem disponíveis.

### RNF-08 — Capacidade inicial
O sistema deve continuar utilizável com até 50 visitantes simultâneos consultando o catálogo e até 5 pessoas autorizadas usando a área administrativa ao mesmo tempo.

**Critério de aceitação:** realizar avaliação de carga com o catálogo e os fluxos representativos antes do lançamento; registrar tempos, erros e limites observados. A capacidade deverá ser revista se o volume da loja crescer.

### RNF-09 — Imagens e conteúdo visual
Imagens não devem impedir a leitura do nome, descrição e preço dos produtos. Conteúdo visual deve se adaptar à conexão disponível e apresentar uma alternativa clara quando uma imagem não puder ser exibida.

## 3. Segurança

### RNF-10 — Acesso administrativo restrito
Somente pessoas autorizadas pela loja podem acessar informações e ações administrativas. Clientes não devem precisar de conta para navegar no catálogo público.

**Critério de aceitação:** pessoas sem autorização não conseguem consultar ou alterar dados e funções exclusivas da administração, mesmo que tentem acessar uma página diretamente.

### RNF-11 — Permissões adequadas
Cada pessoa autorizada deve ter acesso somente às funções necessárias para sua responsabilidade. A remoção ou desativação de uma autorização deve impedir novos acessos administrativos.

### RNF-12 — Proteção das credenciais
Senhas não podem ser guardadas em formato que permita leitura direta nem exibidas em páginas, mensagens de erro ou registros de atividade. O sistema deve reduzir o risco de tentativas repetidas de adivinhar uma senha e oferecer recuperação de acesso com confirmação segura da identidade.

### RNF-13 — Proteção das informações
Informações privadas devem ser protegidas durante o envio e quando armazenadas. O acesso deve ser permitido apenas a pessoas e funções que realmente precisem delas.

### RNF-14 — Proteção contra uso indevido
O sistema deve reconhecer padrões de acesso abusivo, como repetição excessiva de tentativas de entrada ou envio automatizado de solicitações, e limitar esses padrões sem bloquear desnecessariamente clientes legítimos.

**Critério de aceitação:** testar situações de uso indevido e confirmar que o bloqueio é temporário, compreensível e não expõe credenciais ou dados da loja.

### RNF-15 — Respostas e erros seguros
Mensagens apresentadas a clientes e administradores não devem revelar senhas, dados pessoais de terceiros ou detalhes internos que facilitem um ataque. A equipe responsável deve conseguir investigar problemas sem publicar essas informações.

### RNF-16 — Acompanhamento de ações importantes
Ações administrativas que criem, alterem, ativem, desativem ou removam produtos ou categorias devem poder ser auditadas. O registro deve indicar a conta responsável, a data, a natureza da alteração e os valores antes e depois, e não deve ficar acessível a visitantes.

**Decisão da loja:** só administradores consultam, por uma tela do painel; cada registro é guardado por 14 dias e depois apagado automaticamente.

## 4. Privacidade e tratamento de dados

### RNF-17 — Coleta mínima
O sistema deve coletar apenas os dados necessários às funções da loja. Antes do lançamento, a loja deve definir quais dados pessoais serão tratados, por qual finalidade, quem poderá consultá-los e por quanto tempo serão mantidos.

### RNF-18 — Transparência e descarte
As informações de privacidade devem ser apresentadas de forma clara. Deve existir um procedimento para corrigir ou remover dados quando deixarem de ser necessários, respeitando as obrigações aplicáveis à loja.

### RNF-19 — Separação de informações
Dados de administração, informações privadas e registros de atividade não podem aparecer no catálogo público. O sistema deve limitar consultas públicas ao conteúdo aprovado para divulgação.

## 5. Integridade e continuidade

### RNF-20 — Consistência do catálogo
Preço, disponibilidade, categoria e demais informações essenciais devem passar por validação antes de serem confirmados. Uma falha durante uma alteração não pode deixar o produto parcialmente atualizado nem apresentar como salva uma mudança não confirmada.

### RNF-21 — Evitar operações duplicadas
Uma falha de conexão ou uma tentativa repetida não deve criar produtos duplicados nem registrar a mesma alteração mais de uma vez sem que isso seja intencional.

### RNF-22 — Disponibilidade mensal
A meta inicial é manter o sistema disponível em pelo menos 99,5% do tempo de cada mês, exceto períodos de manutenção programada avisados com pelo menos 24 horas de antecedência. Em um mês de 30 dias, essa meta admite aproximadamente 3 horas e 36 minutos de indisponibilidade.

**Critério de aceitação:** calcular a disponibilidade por verificações independentes ao menos uma vez por minuto, abrangendo página inicial, catálogo, detalhe de produto e acesso administrativo. Uma falha em qualquer fluxo essencial conta como indisponibilidade. Manutenções avisadas com pelo menos 24 horas de antecedência são excluídas do cálculo. Se a hospedagem escolhida não puder sustentar a meta, a loja deve rever a meta antes de anunciar disponibilidade contínua.

### RNF-23 — Degradação compreensível
Quando uma parte do sistema estiver indisponível, as demais partes que ainda funcionam devem continuar acessíveis quando possível. O sistema deve explicar claramente quando não consegue confirmar uma operação e não deve mostrar dados desatualizados como se fossem atuais.

### RNF-24 — Cópias de segurança
Deve haver cópia de segurança periódica das informações da loja, guardada separadamente do sistema principal e protegida contra acesso indevido.

**Meta inicial sugerida:** uma cópia diária, com retenção de pelo menos 30 dias. Uma falha ao gerar ou validar a cópia deve avisar a pessoa responsável em até uma hora após ser detectada, para permitir correção antes da próxima cópia prevista.

### RNF-25 — Recuperação
A loja deve conseguir restaurar o catálogo e a administração após perda ou falha grave.

**Metas iniciais sugeridas:** retomar o serviço em até 8 horas e perder no máximo as alterações feitas nas últimas 24 horas. A restauração deve ser ensaiada antes do lançamento e pelo menos a cada trimestre. Imagens e outros arquivos da loja também devem fazer parte do plano de recuperação.

### RNF-26 — Comunicação de incidentes
Deve haver responsáveis definidos para receber avisos de indisponibilidade e problemas de segurança, avaliar o impacto e comunicar as pessoas afetadas quando necessário.

**Decisão da loja:** os avisos aparecem na tela de Alertas do painel e são enviados por e-mail ao responsável pela loja. O endereço é uma configuração do sistema.

**Critério de aceitação:** antes do lançamento, registrar responsáveis, canal de contato, procedimento de resposta e prazo interno para a primeira avaliação de um incidente.

## 6. Acessibilidade e diferentes dispositivos

### RNF-27 — Navegação acessível
As principais tarefas de clientes e administradores devem poder ser realizadas sem depender do mouse. Elementos interativos devem ter foco visível, nomes compreensíveis e instruções claras.

### RNF-28 — Leitura e percepção
Textos e controles devem ter contraste suficiente, permitir ampliação de texto sem perda de conteúdo e não depender somente de cor, som ou animação para comunicar informação.

### RNF-29 — Compatibilidade com recursos assistivos
O catálogo e a área administrativa devem ser compreensíveis com leitores de tela e outras formas comuns de assistência. Campos, botões, mensagens de erro e mudanças de estado devem ter identificação e descrição úteis.

### RNF-30 — Movimento e animações
Animações não devem atrapalhar leitura ou tarefas. O sistema deve respeitar a preferência de reduzir movimento e fornecer uma forma de pausar animações contínuas.

### RNF-31 — Adaptação a telas
As páginas devem permanecer utilizáveis em celulares, tablets e computadores, com larguras de 320 a 1.920 pixels, sem exigir rolagem horizontal para o conteúdo comum. Navegação, filtros e formulários devem funcionar por toque e por mouse.

### RNF-32 — Navegadores suportados
Antes do lançamento, a loja deve definir os navegadores e aparelhos que serão oficialmente suportados. Os fluxos principais devem ser verificados neles antes de cada lançamento.

**Decisão da loja:** versões estáveis atuais dos principais navegadores, com prioridade para Chrome, Brave e Edge. Todos os aparelhos devem funcionar, com prioridade para celulares e tablets; os testes antes de cada lançamento começam por esses.

## 7. Manutenção e operação

### RNF-33 — Mudanças verificáveis
Cada requisito deve ter uma forma observável de confirmar seu atendimento. Antes de uma nova versão chegar aos clientes, os fluxos afetados devem ser verificados em ambiente de avaliação e o resultado registrado.

### RNF-34 — Continuidade do conhecimento
Regras da loja, decisões, instruções de uso, manutenção e recuperação devem permanecer documentadas e atualizadas. A operação não deve depender do conhecimento exclusivo de uma pessoa ou de uma conversa anterior.

### RNF-35 — Alterações reversíveis
Deve existir um procedimento para interromper uma mudança problemática e retornar à última versão estável sem perder dados válidos da loja.

### RNF-36 — Operação responsável
A loja deve saber quem cuida de acessos, atualização do catálogo, cópias de segurança, incidentes e comunicação de indisponibilidade.

## 8. Decisões da loja (14/12/2026)

- **Metas:** a loja aceita as metas iniciais deste documento (páginas em até 3 s, busca em até 2 s, 99,5% de disponibilidade mensal, cópia diária com retenção de 30 dias, recuperação em até 8 horas com perda máxima de 24 horas).
- **Navegadores e aparelhos:** todos os principais, com prioridade para Chrome, Brave e Edge, celulares e tablets (RNF-32).
- **Auditoria:** só administradores, retenção de 14 dias, com tela de consulta (RNF-16).
- **Alertas:** no painel e por e-mail ao responsável (RNF-26).
- **Hospedagem:** VPS em avaliação. A meta de 99,5% deve ser revista se a VPS escolhida não puder sustentá-la.

Ainda a confirmar com a loja:

- Volume real esperado de produtos e acessos simultâneos (a premissa atual é 1.000 produtos e 50 acessos).
- Quais informações de clientes serão armazenadas, se houver alguma, e por quanto tempo.
- Pessoas responsáveis por segurança, privacidade e operação, além do responsável pelos alertas.
