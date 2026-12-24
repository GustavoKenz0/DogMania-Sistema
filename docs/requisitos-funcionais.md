# Requisitos funcionais — Dogmania Pet Shop

**Versão:** 1.1  
**Data:** 15/12/2026  
**Base:** funcionalidades encontradas no código atual do projeto, ajustadas às decisões da loja de 14/12/2026.

> **Versão 1.1:** limites de cadastro unificados, Sala dos Agentes removida e novos requisitos da seção 9 (gestão de categorias, histórico de alterações e alertas por e-mail). Onde este documento e [regras-de-negocio.md](regras-de-negocio.md) divergirem, valem as regras de negócio.

## 1. Objetivo e convenções

Este documento descreve o que clientes, administradores e serviços de apoio conseguem fazer na Dogmania. Os requisitos representam o comportamento implementado no projeto no momento desta revisão. Eles não são uma lista de funcionalidades desejadas para o futuro.

Cada requisito tem um identificador estável, um estado e critérios de aceite que podem ser conferidos pela interface ou pelo comportamento do serviço.

- **Implementado** significa que o comportamento está presente no código.
- **Condicional** significa que depende de integração ou configuração externa para estar disponível em determinado ambiente.
- **Fora do escopo atual** identifica uma capacidade que o sistema ainda não oferece.

## 2. Atores

| Ator | Descrição |
| --- | --- |
| Visitante ou cliente | Pessoa que navega pelo catálogo sem criar conta. |
| Administrador | Integrante da equipe com conta ativa e papel autorizado para administrar produtos e acessar áreas internas. |
| Serviços de apoio | Componentes que mantêm o catálogo disponível, verificam o serviço e fornecem informações aos avisos operacionais. |

## 3. Requisitos do cliente

### RF-CLI-01 — Apresentar a loja e os destaques

**Estado:** Implementado.  
**Requisito:** O sistema deve apresentar uma página inicial com a identidade da Dogmania, banners, destaques disponíveis e atalhos para explorar produtos, falar com a loja e localizar a unidade.

**Critérios de aceite:**

- A página inicial apresenta o carrossel de banners e seus controles de navegação.
- O carrossel avança automaticamente a cada seis segundos.
- Uma interação do visitante (ponteiro, toque, setas, indicadores ou teclado) pausa o avanço automático, que retoma depois da interação (RN-47).
- A página mostra até quatro produtos ativos em destaque, conforme os dados carregados.
- Os atalhos permitem abrir o catálogo, iniciar uma conversa no WhatsApp ou abrir a localização da loja no mapa.
- Se os destaques não puderem ser carregados, a página informa a indisponibilidade e oferece nova tentativa e contato com a loja.

### RF-CLI-02 — Navegar pelas categorias

**Estado:** Implementado.  
**Requisito:** O cliente deve poder abrir a listagem geral ou navegar pelas categorias do catálogo.

**Categorias disponíveis:** Todos os produtos, Cães, Gatos, Pássaros, Peixes, Outros Pets, Rações, Higiene e Brinquedos.

**Critérios de aceite:**

- Selecionar uma categoria abre a listagem já filtrada por ela.
- Selecionar Todos os produtos remove o filtro de categoria.
- O menu de categoria permite visualizar as opções de subcategoria aplicáveis.
- O menu pode ser usado com mouse, toque ou teclado.

### RF-CLI-03 — Pesquisar produtos

**Estado:** Implementado.  
**Requisito:** O cliente deve poder pesquisar produtos pelo nome ou pela descrição.

**Critérios de aceite:**

- A busca pode ser iniciada pelo campo do cabeçalho da loja.
- Ao enviar a busca, o sistema abre o catálogo com o termo pesquisado.
- A listagem mostra os produtos disponíveis cujo nome ou descrição corresponde ao termo.
- O termo permanece associado à seleção atual do catálogo ao navegar entre categorias.

### RF-CLI-04 — Filtrar por subcategoria

**Estado:** Implementado.  
**Requisito:** O cliente deve poder escolher uma subcategoria e ver produtos classificados explicitamente para aquela opção.

**Critérios de aceite:**

- Escolher uma subcategoria abre a listagem correspondente, preservando também o termo de busca quando houver.
- Quando uma subcategoria fizer parte de uma seção compartilhada, a listagem pode incluir produtos relacionados por classificação cadastrada.
- O filtro não deve atribuir produtos a uma subcategoria apenas por coincidência no nome ou na descrição.
- A seleção atual pode ser removida para voltar à categoria principal.
- Se o endereço da página contiver uma categoria ou subcategoria inválida, o sistema descarta a seleção inválida.

### RF-CLI-05 — Consultar o catálogo

**Estado:** Implementado.  
**Requisito:** O catálogo deve apresentar produtos disponíveis em cartões com informações suficientes para identificá-los e abrir seus detalhes.

**Critérios de aceite:**

- A listagem pública mostra somente produtos ativos.
- Cada cartão mostra foto, nome, categoria, preço e selo opcional quando informado.
- O sistema informa a quantidade de resultados disponíveis para os filtros atuais.
- Selecionar um cartão ou seu produto abre a página individual correspondente.

### RF-CLI-06 — Exibir a página de um produto

**Estado:** Implementado.  
**Requisito:** O cliente deve poder consultar os detalhes de um produto disponível.

**Critérios de aceite:**

- A página apresenta foto, nome, preço, descrição, categoria e selo opcional.
- A página oferece uma ação para conversar com a loja sobre aquele produto.
- Quando existirem produtos relacionados disponíveis, o sistema pode apresentá-los para navegação.
- Um produto inexistente, excluído ou Sem estoque mostra somente "produto não encontrado", sem nenhum dado do item (RN-19, RN-28).
- Se os dados não puderem ser carregados, a página informa a falha e permite tentar novamente.

### RF-CLI-07 — Iniciar contato de compra pelo WhatsApp

**Estado:** Implementado.  
**Requisito:** O cliente deve poder iniciar contato com a loja a partir da home, de um cartão ou de uma página de produto.

**Critérios de aceite:**

- Os links abrem a conversa com o número oficial da Dogmania.
- A ação iniciada em um cartão preenche uma mensagem com o nome e o preço do produto e pergunta se ele está disponível.
- A ação iniciada na página do produto preenche uma mensagem com nome, categoria e preço e permite perguntar sobre disponibilidade, entrega ou retirada e formas de pagamento.
- Os atalhos gerais de contato abrem a conversa sem exigir a seleção de um produto.

### RF-CLI-08 — Consultar informações da loja

**Estado:** Implementado.  
**Requisito:** O cliente deve encontrar os canais e dados básicos de atendimento da loja.

**Critérios de aceite:**

- O rodapé apresenta endereço, CEP, dias e horários de funcionamento, telefones, WhatsApp e Instagram.
- O atalho de localização abre a busca da loja no mapa.
- Os telefones permitem iniciar uma chamada em dispositivos compatíveis.

### RF-NAV-01 — Abrir páginas diretamente

**Estado:** Implementado, condicionado à configuração correta da hospedagem.  
**Requisito:** O visitante ou administrador deve poder abrir, compartilhar e recarregar diretamente os endereços das páginas do sistema.

**Critérios de aceite:**

- A home, o catálogo, a página individual de produto e o painel podem ser abertos pelo endereço correspondente, sem navegar primeiro pela home.
- Recarregar `/produtos` preserva a busca, a categoria e a subcategoria válidas indicadas no endereço.
- Abrir `/admin` diretamente apresenta o acesso administrativo. A hospedagem pode exigir uma etapa própria de acesso antes do painel.
- O atalho `/dogmania-painel` leva ao painel administrativo.
- Uma página de produto aberta pelo seu endereço mostra os dados do item correspondente ou informa que ele não está disponível.
### RF-CLI-09 — Informar estados da listagem

**Estado:** Implementado.  
**Requisito:** O catálogo deve informar claramente quando está carregando, quando ocorre uma falha e quando não há produtos correspondentes.

**Critérios de aceite:**

- Durante o carregamento, a página apresenta uma indicação visual de progresso.
- Em caso de falha, a página informa que a disponibilidade ainda não pôde ser confirmada, permite tentar novamente e oferece contato com a loja.
- Sem resultados, a página explica que nenhum produto corresponde à busca ou aos filtros e sugere ajustar os critérios.
- Uma falha no carregamento não deve ser interpretada como confirmação de que não há produtos disponíveis.

## 4. Requisitos da equipe administradora

### RF-ADM-01 — Entrar na área administrativa

**Estado:** Implementado.  
**Requisito:** Um administrador deve poder acessar as funções internas usando seu e-mail e senha de uma conta autorizada.

**Critérios de aceite:**

- A tela solicita e-mail e senha e permite mostrar ou ocultar a senha digitada.
- Campos inválidos ou credenciais recusadas geram uma mensagem de erro compreensível.
- Somente contas ativas com papel autorizado podem acessar as funções internas.
- Usuários sem sessão válida recebem a tela de login.
- A rota `/dogmania-painel` encaminha o administrador à área administrativa.
- Nenhuma função pública permite criar uma conta administrativa.

### RF-ADM-02 — Manter e encerrar a sessão administrativa

**Estado:** Implementado.  
**Requisito:** O sistema deve manter a sessão administrativa enquanto válida, confirmá-la ao abrir o painel e permitir encerrá-la.

**Critérios de aceite:**

- Ao abrir o painel com uma sessão existente, o sistema consulta se ela ainda é válida e apresenta a identidade do administrador autorizado.
- Se a sessão estiver expirada ou inválida, o sistema retorna ao login e não mantém acesso aos dados administrativos.
- Se não for possível confirmar a sessão por indisponibilidade do serviço, o sistema informa o problema e permite tentar novamente.
- A ação Sair encerra a sessão na aba e remove os dados administrativos mantidos em memória pelo painel.
- A sessão expira após 2 horas sem atividade (RN-44).
- Não existe recuperação ou renovação automática de sessão após seu vencimento.

### RF-ADM-03 — Abrir a loja ou sair do painel

**Estado:** Implementado.  
**Requisito:** O administrador deve poder abrir a vitrine e encerrar o acesso ao painel.

**Critérios de aceite:**

- O painel oferece o atalho Ver loja.
- O painel oferece a ação Sair em sua área autenticada.

### RF-ADM-04 — Consultar produtos para administração

**Estado:** Implementado.  
**Requisito:** O administrador deve poder consultar todos os produtos cadastrados, incluindo os que não estão à venda.

**Critérios de aceite:**

- Cada item apresenta imagem, categoria, nome, preço e estado À venda ou Sem estoque.
- A tela apresenta contagem de itens cadastrados, itens à venda e itens sem estoque.
- A lista administrativa inclui produtos ativos e inativos.
- A tela informa carregamento, erro e resultado vazio conforme o estado da consulta.

### RF-ADM-05 — Pesquisar e filtrar a lista administrativa

**Estado:** Implementado.  
**Requisito:** O administrador deve poder localizar produtos pelo nome ou categoria e filtrar a lista pelo estado de disponibilidade.

**Critérios de aceite:**

- A busca considera nome e categoria.
- O filtro oferece todos os produtos, os que estão à venda e os sem estoque.
- Alterar a busca ou o filtro atualiza a lista mostrada sem alterar os registros.

### RF-ADM-06 — Cadastrar produto

**Estado:** Implementado.  
**Requisito:** O administrador deve poder cadastrar um produto para inclusão no catálogo.

**Informações do cadastro:** nome, preço, categoria, subcategoria opcional, descrição, imagem, selo opcional e disponibilidade para venda.

**Critérios de aceite:**

- O produto só é salvo após o serviço confirmar o cadastro.
- O estado inicial pode ser definido como disponível ou sem estoque.
- Após salvar, a lista administrativa e as consultas do catálogo são atualizadas.
- Em caso de falha, o painel mostra a mensagem recebida e conserva os dados preenchidos no formulário para correção ou nova tentativa.

### RF-ADM-07 — Editar produto

**Estado:** Implementado.  
**Requisito:** O administrador deve poder alterar os dados de um produto existente.

**Critérios de aceite:**

- O formulário abre com os dados atuais do produto.
- O administrador pode atualizar as informações e salvá-las.
- Cancelar fecha o formulário sem salvar a edição em andamento.
- O painel informa o resultado da operação e atualiza a lista depois da confirmação.

### RF-ADM-08 — Validar dados do produto

**Estado:** Implementado.  
**Requisito:** O sistema deve impedir que produtos sejam salvos com informações obrigatórias ausentes ou formatos não aceitos.

**Critérios de aceite:**

- O nome é obrigatório e pode ter até 150 caracteres.
- O preço é obrigatório, maior que zero e aceita até duas casas decimais, com limite máximo de R$ 500.000,00 na tela e no serviço.
- A categoria é obrigatória e deve corresponder a uma categoria cadastrada.
- A descrição é obrigatória e tem no máximo 5.000 caracteres, na tela e no serviço.
- A subcategoria é opcional. Para novas classificações, o formulário oferece opções da categoria selecionada; quando preenchida, deve conter de 2 a 80 caracteres aceitos pelo serviço.
- Ao editar um produto antigo com subcategoria já salva que não esteja entre as opções atuais, o formulário preserva esse valor até o administrador alterá-lo ou removê-lo.
- A imagem é obrigatória e deve usar um endereço HTTPS completo de até 2.048 caracteres.
- O selo é opcional e tem no máximo 30 caracteres, na tela e no serviço.
- Valores inválidos produzem uma indicação de erro e impedem a confirmação do cadastro ou edição.

### RF-ADM-09 — Pré-visualizar a imagem do produto

**Estado:** Implementado.  
**Requisito:** O administrador deve poder conferir a imagem informada antes de salvar o produto.

**Critérios de aceite:**

- O formulário apresenta uma prévia quando o endereço informado usa HTTPS.
- Se a imagem não carregar, o formulário informa que a prévia falhou e orienta a conferir o endereço.

### RF-ADM-10 — Enviar uma imagem do dispositivo

**Estado:** Condicional.  
**Requisito:** Quando o armazenamento de imagens estiver habilitado no ambiente, o administrador deve poder enviar uma imagem pelo formulário do produto.

**Critérios de aceite:**

- São aceitos arquivos JPG/JPEG, PNG ou WebP de até 5 MB.
- Arquivos vazios, acima do limite ou de formato/conteúdo inválido são recusados.
- O sistema só preenche a imagem do produto após confirmar o envio e receber o endereço final.
- O produto aceita até 6 fotos. O administrador pode escolher várias de uma vez, e cada uma é enviada sozinha, sem botão de envio.
- Cada foto mostra um X para excluir e uma opção para virar a principal. Fotos, ordem e exclusões só valem depois de salvar o produto.
- A falha no envio de uma foto não afeta as outras e permite tentar de novo.
- Se o armazenamento não estiver habilitado ou o envio falhar, o formulário informa o problema e permite usar outro endereço HTTPS.

### RF-ADM-11 — Alterar disponibilidade do produto

**Estado:** Implementado.  
**Requisito:** O administrador deve poder marcar um produto como disponível ou sem estoque sem removê-lo do cadastro.

**Critérios de aceite:**

- Marcar Sem estoque conserva o registro e o mostra como inativo na lista administrativa.
- Um produto inativo deixa de aparecer na home, nos resultados públicos, nos relacionados e na página de produto como disponível.
- A ação Voltar ao estoque reativa o produto e permite que volte a aparecer no catálogo público.
- A alteração de disponibilidade é persistida e o painel confirma o resultado.

### RF-ADM-12 — Excluir produto

**Estado:** Implementado.  
**Requisito:** O administrador deve poder excluir definitivamente um produto cadastrado.

**Critérios de aceite:**

- O painel solicita confirmação antes de remover o produto.
- Cancelar a confirmação mantém o produto cadastrado.
- Confirmar remove o registro e atualiza a lista.
- Em caso de falha, o painel informa o erro e não apresenta a exclusão como concluída.

## 5. Avisos operacionais

### RF-OPS-01 — Consultar avisos de funcionamento

**Estado:** Condicional.  
**Requisito:** Quando o monitoramento estiver configurado, administradores devem poder consultar a prontidão do serviço, que verifica o acesso ao banco, e ver falhas e recuperações registradas.

**Critérios de aceite:**

- A seção Alertas apresenta o estado conhecido da prontidão do serviço e da conexão com o banco.
- A tela distingue funcionamento normal, falha, serviço em repouso e situação desconhecida quando aplicável.
- Administradores podem atualizar a consulta e visualizar até 30 eventos recentes.
- A tela informa carregamento, falha de comunicação ou indisponibilidade dos dados.
- A seção exige uma sessão administrativa válida.

### RF-OPS-03 — Registrar alterações de produtos

**Estado:** Implementado.  
**Requisito:** O sistema deve registrar operações de inclusão, edição e remoção de produtos para auditoria.

**Critérios de aceite:**

- Inclusão, alteração e remoção geram registros de auditoria associados à operação.
- A alteração de disponibilidade é registrada como mudança no produto.
- A conta de uso da aplicação não pode editar ou remover diretamente os registros de auditoria.
- A auditoria não é apresentada como prova de que o dono administrativo do banco não possa alterar os dados.

### RF-OPS-04 — Informar a disponibilidade do serviço

**Estado:** Implementado para verificação por ferramentas de operação.  
**Requisito:** O serviço deve permitir diferenciar se o processo está ativo e se também consegue acessar os dados necessários ao catálogo.

**Critérios de aceite:**

- A checagem básica indica se o processo está respondendo.
- A checagem de prontidão indica indisponibilidade quando não consegue acessar o banco.
- A resposta de cada checagem não expõe detalhes privados de conexão.

## 6. Regras comuns de negócio e acesso

### RF-COM-01 — Usar o catálogo sem cadastro de cliente

**Estado:** Implementado.  
**Requisito:** Clientes devem poder navegar e iniciar contato sem criar conta ou entrar no site.

### RF-COM-02 — Proteger as funções administrativas

**Estado:** Implementado.  
**Requisito:** Consultar a lista administrativa, cadastrar, editar, pausar, excluir produtos, enviar imagens, gerenciar categorias, consultar avisos e o histórico de alterações exige uma conta ativa com papel autorizado.

**Critérios de aceite:**

- Esconder um botão ou uma página sem autorização não substitui a verificação do acesso à operação.
- Uma chamada anônima ou sem autorização não executa a operação administrativa.
- A conta é revalidada durante o uso das funções protegidas.

### RF-COM-03 — Limitar tentativas de login

**Estado:** Implementado por instância.  
**Requisito:** O sistema deve reduzir tentativas repetidas de login em curto período.

**Critérios de aceite:**

- Após 10 tentativas do mesmo endereço de origem em cinco minutos, a autenticação retorna a mensagem para aguardar alguns minutos.
- A contagem é aplicada por instância do serviço e inclui tentativas aceitas.

### RF-COM-04 — Sincronizar mudanças do catálogo

**Estado:** Implementado.  
**Requisito:** Após uma mudança confirmada, a lista administrativa deve refletir os dados novos e outras abas abertas devem buscar o catálogo atualizado.

**Critérios de aceite:**

- O painel atualiza suas consultas após cadastro, edição, mudança de disponibilidade ou exclusão.
- Outras abas recebem um aviso para atualizar os dados.
- O catálogo também é atualizado periodicamente enquanto estiver aberto.

## 7. Opções de subcategoria do catálogo

As opções abaixo correspondem às listas atualmente oferecidas no menu e no formulário de cadastro. Produtos sem subcategoria continuam acessíveis pela categoria principal.

| Categoria | Subcategorias disponíveis |
| --- | --- |
| Cães | Ração; Petiscos e Ossos; Tapetes, Fraldas e Banheiros; Farmácia; Brinquedos; Coleiras, Guias e Peitorais; Beleza e Limpeza; Camas e Cobertores; Casas e Tocas; Acessórios de Alimentação; Acessórios de Transporte; Portões, Grades e Escadas; Roupas. |
| Gatos | Ração; Petiscos; Areias e Banheiros; Farmácia; Brinquedos e Arranhadores; Coleiras, Guias e Peitorais; Beleza e Limpeza; Camas e Cobertores; Casas e Tocas; Acessórios de Alimentação; Caixas de Transporte; Telas e Proteção. |
| Pássaros | Rações e Sementes; Petiscos e Frutas; Gaiolas e Viveiros; Brinquedos e Poleiros; Comedouros e Bebedouros; Higiene e Limpeza; Saúde e Suplementos; Acessórios de Transporte. |
| Peixes | Ração; Aquários e Beteiras; Filtros e Bombas; Decoração e Plantas; Substratos e Cascalhos; Iluminação e Aquecimento; Tratamento da Água; Saúde e Cuidados; Acessórios de Alimentação. |
| Outros Pets | Rações e Alimentos; Petiscos; Gaiolas, Cercados e Terrários; Camas, Tocas e Ninhos; Brinquedos e Exercício; Higiene e Forração; Comedouros e Bebedouros; Saúde e Suplementos; Acessórios de Transporte. |
| Rações | Ração para cães; Ração para gatos; Rações e Sementes para pássaros; Ração para peixes; Alimentos para outros pets; Petiscos e Ossos para cães; Petiscos para gatos; Petiscos para pássaros; Petiscos para outros pets. |
| Higiene | Shampoos e Condicionadores; Escovas e Pentes; Tapetes, Fraldas e Banheiros; Areias e Banheiros; Higiene Bucal; Limpeza de Ambientes; Higiene para pássaros; Tratamento da Água; Higiene e Forração para outros pets. |
| Brinquedos | Brinquedos para cães; Brinquedos e Arranhadores para gatos; Brinquedos e Poleiros para pássaros; Brinquedos e Exercício para outros pets. |

## 8. Capacidades que não são requisitos implementados

Os itens abaixo são limites do sistema atual, não funções que possam ser presumidas como existentes:

- cadastro, login ou perfil de cliente;
- carrinho de compras ou fechamento de pedido dentro do site;
- cobrança, pagamento ou emissão de comprovante;
- cálculo de frete, agendamento de entrega ou gestão de retirada;
- contagem numérica de unidades em estoque;
- criação de contas de administrador pelo próprio painel;
- garantia de que um link externo de WhatsApp foi recebido ou que a venda foi concluída.

## 9. Requisitos novos decididos pela loja

Estes requisitos ainda não existem na referência e devem ser construídos.

### RF-ADM-NOV-01 — Gerenciar categorias e subcategorias

**Estado:** Novo.  
**Requisito:** Administradores devem poder criar, editar e excluir categorias e subcategorias pelo painel (RN-10).

**Critérios de aceite:**

- O sistema começa com as oito categorias e as subcategorias da seção 7.
- Nome obrigatório, único sem diferenciar maiúsculas e minúsculas, e diferente de "Todos".
- Renomear atualiza a classificação dos produtos vinculados.
- Excluir só é permitido sem produtos vinculados; caso contrário, o painel informa quantos são.
- Excluir uma subcategoria exige mover antes seus produtos para outra subcategoria; o painel informa quantos são.
- A gestão fica acessível pelo painel principal do administrador.
- Ao criar ou editar uma subcategoria, o administrador pode ligá-la a outras subcategorias; o produto cadastrado numa delas aparece automaticamente nas ligadas, sem cadastro duplicado (RN-12).
- Mudanças confirmadas aparecem no menu público, nos filtros e no formulário de produto.
- Toda mudança gera registro de auditoria.

### RF-ADM-NOV-02 — Consultar o histórico de alterações

**Estado:** Novo.  
**Requisito:** Administradores devem poder consultar, em uma tela do painel, os registros de auditoria dos últimos 14 dias (RN-38).

**Critérios de aceite:**

- Cada registro mostra data/hora, conta responsável, ação, item e valores antes e depois.
- Filtros por período, tipo de ação e produto ou categoria.
- Registros com mais de 14 dias são apagados automaticamente.
- Os registros não podem ser editados nem apagados pelo painel.
- Visitantes e contas não autorizadas não acessam a tela.

### RF-OPS-NOV-01 — Enviar alertas de falha por e-mail

**Estado:** Novo.  
**Requisito:** Além da tela de Alertas, falhas e recuperações devem gerar e-mail para o responsável pela loja (RN-40).

**Critérios de aceite:**

- O endereço de destino é configurável e não fica gravado no código.
- O mesmo problema em aberto não gera e-mails repetidos; a recuperação gera um novo aviso.
- Falha ao enviar o e-mail fica registrada na tela de Alertas.

