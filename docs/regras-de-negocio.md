# Regras de negócio — Dogmania

**Versão:** 2.5  
**Data:** 28/12/2026  
**Finalidade:** reunir em um só lugar as regras que orientam a loja digital, o catálogo e o trabalho administrativo.

Esta versão incorpora as decisões tomadas pela loja em 14/12/2026 e as respostas de 15/12/2026 (horários, identidade visual, carrossel, produto fora do catálogo, subcategorias, sessão e edição simultânea). As decisões estão resumidas na seção 9. A Sala dos Agentes saiu do escopo do sistema.

## 1. Pessoas e áreas do sistema

### RN-01 — Acesso de clientes
Qualquer visitante pode consultar a loja, navegar pelo catálogo e iniciar contato sem criar uma conta.

### RN-02 — Acesso de administradores
Somente uma conta administrativa ativa e autorizada pode acessar a gestão de produtos, de categorias e as funções internas da loja.

### RN-03 — Papéis administrativos
Existem dois papéis, ADMIN e SUPER_ADMIN, com **exatamente as mesmas permissões**. A diferença é só de uso:

- **ADMIN:** conta usada pelo sistema da loja no dia a dia.
- **SUPER_ADMIN:** conta pessoal do administrador (dono) da loja.

Nenhuma função é exclusiva de um dos papéis. Os registros de auditoria identificam qual conta fez cada ação.

## 2. Cadastro e manutenção de produtos

### RN-04 — Informações de um produto
Um produto é descrito por nome, descrição, preço, categoria, imagem e estado de disponibilidade. Subcategoria e selo promocional são opcionais.

### RN-05 — Informações obrigatórias
Um produto não deve ser salvo sem nome, descrição, preço válido, categoria e imagem. O sistema deve apresentar o problema e permitir correção antes de concluir o cadastro ou a edição.

### RN-06 — Nome
O nome é obrigatório e deve ter entre 2 e 150 caracteres, desconsiderando espaços excedentes no início e no fim.

### RN-07 — Descrição
A descrição é obrigatória, deve explicar o produto de forma clara e pode ter **no máximo 5.000 caracteres**. O mesmo limite vale na tela, no serviço e em qualquer outra forma de cadastro ou edição.

### RN-08 — Preço anunciado
O preço deve ser maior que zero, expresso em reais e ter no máximo duas casas decimais. O **preço máximo é R$ 500.000,00**. O valor informado deve ser preservado sem arredondamentos inesperados. O mesmo limite vale na tela e no serviço.

### RN-09 — Categoria
Cada produto deve pertencer a uma categoria principal cadastrada. O sistema começa com as categorias pré-definidas: Cães, Gatos, Pássaros, Peixes, Outros Pets, Rações, Higiene e Brinquedos.

Na navegação, Todos significa consultar o catálogo inteiro; não é uma categoria para cadastrar produtos.

### RN-10 — Gestão de categorias
Os administradores podem **criar, editar e excluir** categorias e subcategorias pelo painel.

- O nome de uma categoria é obrigatório, único (sem diferenciar maiúsculas e minúsculas) e não pode ser "Todos".
- Renomear uma categoria atualiza a classificação dos produtos que já pertencem a ela.
- Uma categoria só pode ser excluída quando não tiver produtos vinculados. Se tiver, o painel informa quantos produtos são e pede que sejam movidos para outra categoria antes.
- Toda criação, edição e exclusão de categoria exige confirmação do servidor e gera registro de auditoria.
- As mudanças passam a valer no catálogo público e no formulário de produto assim que forem confirmadas.
- A gestão de categorias e subcategorias fica acessível pelo **painel principal** do administrador.

**Subcategorias:** os administradores também podem criar, editar e excluir subcategorias.

- O nome de uma subcategoria é obrigatório e único dentro da sua categoria (sem diferenciar maiúsculas e minúsculas).
- Renomear uma subcategoria atualiza a classificação dos produtos que já pertencem a ela.
- Uma subcategoria só pode ser excluída depois que seus produtos forem **movidos para outra subcategoria**. Se houver produtos vinculados, o painel informa quantos são e pede que sejam movidos antes. Os produtos não são apagados nem ficam sem classificação por causa da exclusão.
- Criação, edição e exclusão de subcategoria seguem as mesmas exigências de confirmação e auditoria das categorias.

### RN-11 — Subcategoria
A subcategoria detalha a categoria principal. Ela é opcional. Quando for preenchida em um novo produto, deve ser escolhida entre as opções cadastradas para a categoria selecionada.

Mudar a categoria de um produto durante um novo cadastro limpa a subcategoria escolhida anteriormente. Ao editar produtos antigos, uma subcategoria histórica que não esteja mais nas opções atuais é preservada até que o administrador a altere ou remova.

### RN-12 — Classificação compartilhada
Algumas subcategorias conectam uma categoria de animal a uma seção geral da loja. A ligação é **automática e definida pelo administrador**:

- Ao criar ou editar uma subcategoria no painel, o administrador pode marcar em quais outras subcategorias ela também aparece. Exemplo: "Cães > Ração" ligada a "Rações > Ração para cães".
- O produto é cadastrado **uma única vez**, numa subcategoria. Ele aparece automaticamente em todas as subcategorias ligadas a ela, sem cadastro duplicado.
- A ligação vale nos dois sentidos: um produto cadastrado em "Rações > Ração para cães" também aparece em "Cães > Ração".
- Desfazer uma ligação tira os produtos da subcategoria ligada, sem alterar o cadastro deles. Excluir uma subcategoria desfaz as suas ligações.
- Criar ou desfazer uma ligação exige confirmação do servidor e gera registro de auditoria.
- O sistema começa com as ligações óbvias da taxonomia inicial (seção 8), como ração, petiscos e brinquedos de cada animal. Os administradores podem ajustá-las depois.

Um produto só aparece numa seção pelas ligações cadastradas. Não se deve inferir sua categoria pelo nome ou pela descrição do produto.

### RN-13 — Selo do produto
O selo é um texto opcional exibido para destacar uma informação curta, como uma chamada promocional. Ele pode ter **no máximo 30 caracteres**, em todos os pontos de cadastro. O selo não altera o preço e, por si só, não concede desconto.

### RN-13a — Produto em promoção
Um produto está **em promoção** quando o selo contém "promo", sem diferenciar maiúsculas e sem acento (ex.: "Promoção", "Promo de Natal"). Só produtos À venda aparecem na faixa de promoções da home; o painel tem uma aba com todos os produtos em promoção. Continua valendo a RN-13: o selo não muda o preço (decisão do Kenzo em 17/12/2026, [ADR-007](architecture/adrs/ADR-007-promocoes.md)).

### RN-14 — Imagem
Todo produto publicado deve ter uma imagem representativa e pode ter **até 6 fotos** ao todo. A primeira é a principal, e só ela aparece na home e no catálogo; as outras aparecem na página do produto. Cada foto pode ser indicada por um endereço HTTPS ou enviada como arquivo JPG, PNG ou WebP de até 5 MB (decisão do Kenzo em 23/12/2026, [ADR-013](architecture/adrs/ADR-013-varias-fotos-por-produto.md)).

Enquanto as fotos ficarem no plano grátis, a loja envia no máximo **1.800 fotos em 31 dias**, somando todas as contas. Ao chegar ao teto, o painel recusa novos envios e diz quando volta a aceitar (decisão do Kenzo em 24/12/2026).

### RN-15 — Cadastro de produto
Ao criar um produto, o administrador deve conferir as informações antes de salvar. Se o estado não for informado, o produto começa À venda. A lista administrativa e o catálogo público devem refletir a mudança somente depois da confirmação do salvamento.

### RN-16 — Edição de produto
A edição altera as informações do produto existente. Cancelar a edição descarta as mudanças ainda não salvas e mantém os dados anteriores. Se a gravação falhar, o sistema não deve indicar que a alteração foi concluída.

### RN-17 — Exclusão definitiva
Excluir um produto **remove o cadastro para sempre**. Não há arquivamento, lixeira nem restauração pelo painel.

- A exclusão exige confirmação explícita que identifique o produto. Cancelar mantém o produto.
- Após a exclusão, o produto deixa de existir no painel e no catálogo público, e seu endereço passa a mostrar "produto não encontrado".
- A exclusão fica registrada na auditoria pelo prazo da RN-38.

Marcar Sem estoque é diferente de excluir: o produto continua cadastrado e pode voltar a ficar À venda.

## 3. Disponibilidade e estoque

### RN-18 — Estados de venda
Um produto está sempre em um de dois estados: **À venda** ou **Sem estoque**.

### RN-19 — Efeito de marcar Sem estoque
Um produto Sem estoque permanece no cadastro administrativo, mas **não aparece de forma alguma no site público**: nem na home, nem nas listagens, na busca, nos relacionados ou na página de produto. Se alguém abrir o endereço dele diretamente, o site mostra "produto não encontrado", exatamente como para um produto excluído (RN-17). O site público não revela que o produto existe.

### RN-20 — Reativação
Ao voltar ao estado À venda, o produto reaparece no catálogo público.

### RN-21 — Sem controle de quantidade
O sistema não controla quantidade de unidades, reserva, baixa automática ou reposição. O estado À venda/Sem estoque é a única informação de estoque.

## 4. Navegação e consulta do catálogo

### RN-22 — Produtos visíveis
O catálogo público apresenta somente produtos À venda. Produtos inexistentes ou Sem estoque não devem ser apresentados como disponíveis.

### RN-23 — Pesquisa
A pesquisa procura o termo informado no nome ou na descrição do produto. O resultado pode ser combinado com categoria e subcategoria.

### RN-24 — Categorias
O visitante pode consultar todas as categorias cadastradas e abrir uma listagem filtrada por uma delas. Escolher Todos remove a seleção de categoria.

### RN-25 — Subcategorias
O visitante pode escolher uma subcategoria apresentada para a categoria atual. O resultado inclui produtos com classificação correspondente, inclusive as associações compartilhadas da RN-12.

### RN-26 — Combinação de filtros
Busca, categoria e subcategoria selecionadas devem ser aplicadas juntas. A navegação entre categorias deve preservar o termo pesquisado quando aplicável. Uma categoria ou subcategoria inválida ou excluída não deve produzir uma classificação incorreta.

### RN-27 — Informações na listagem
Cada produto disponível deve ser reconhecível por nome, imagem, categoria e preço. O selo pode ser mostrado quando estiver preenchido. A lista deve informar quando não houver resultados.

### RN-28 — Página de produto
A página individual mostra as informações do produto À venda e permite iniciar contato sobre ele. Para um produto inexistente, excluído ou Sem estoque, a página mostra somente "produto não encontrado", sem nome, foto, preço ou outro dado do item (RN-19).

### RN-29 — Produtos relacionados
A página de um produto mostra até 4 produtos relacionados, seguindo estas regras:

- São **somente da mesma categoria principal** do produto aberto. Exemplo: quem olha uma ração vê outras rações.
- Estão À venda e não repetem o próprio produto.
- **Não são completados com produtos de outras categorias.** Se a categoria tiver menos de 4 outros produtos, aparecem só os que existirem. Se não houver nenhum, a seção não é exibida.

### RN-30 — Destaques na página inicial
A página inicial mostra até 4 produtos em destaque, escolhidos **automaticamente**: são os produtos À venda **cadastrados mais recentemente**, do mais novo para o mais antigo. Não há escolha manual de destaques no painel. O site não deve apresentar os destaques como "mais vendidos".

## 5. Atendimento e início de compra

### RN-31 — Compra iniciada por contato
O site permite iniciar uma conversa com a loja pelo WhatsApp. A conversa representa uma consulta comercial, não uma venda concluída.

### RN-32 — Informações enviadas na conversa
Ao iniciar contato a partir de um cartão, a mensagem inclui o nome e o preço apresentado e pergunta sobre disponibilidade. A página individual também inclui categoria e perguntas sobre disponibilidade, entrega ou retirada e formas de pagamento.

### RN-33 — Confirmação comercial
A loja deve confirmar com o cliente a disponibilidade real, o preço aplicável, as condições de entrega ou retirada e as formas de pagamento antes de considerar a venda acertada.

### RN-34 — Limites da compra no site
O sistema não registra pedido, não reserva produto, não calcula frete, não recebe pagamento e não emite comprovante de venda. A conclusão da compra ocorre no atendimento da loja, fora do catálogo.

### RN-35 — Dados de contato da loja
Os dados públicos oficiais, confirmados pela loja, são:

| Dado | Valor |
| --- | --- |
| Endereço | Av. Humaitá, 299 — Maringá/PR |
| CEP | 87014-200 |
| Telefones | (44) 3225-0871 e (44) 3031-7871 |
| WhatsApp | +55 44 9986-5542 (link: `554499865542`) |
| Instagram | @dogmaniamaringa |
| Horário de segunda a sexta | 08:30 às 19:00 |
| Horário de sábado | 08:30 às 12:30 |
| Domingo | Fechado |

Qualquer mudança nesses dados deve ser feita em um único lugar e refletida em todo o site.

## 6. Gestão e controle administrativo

### RN-36 — Pesquisa administrativa
O administrador pode localizar produtos pelo nome ou categoria e filtrar a lista por Todos, À venda ou Sem estoque. A busca não deve alterar os produtos.

### RN-37 — Confirmação e atualização
Após cadastrar, editar, alterar disponibilidade ou excluir um produto ou uma categoria, o painel deve apresentar o resultado confirmado e atualizar os dados exibidos.

### RN-38 — Registro de alterações (auditoria)
Inclusões, edições, mudanças de disponibilidade e exclusões de produtos e de categorias geram registros de auditoria.

- **Conteúdo:** data e hora, conta que fez a ação (ADMIN ou SUPER_ADMIN), tipo de ação, item afetado e os valores antes e depois da mudança.
- **Quem vê:** somente administradores (ADMIN e SUPER_ADMIN).
- **Retenção:** cada registro é guardado por **2 semanas (14 dias)** e depois apagado automaticamente.
- **Tela de consulta:** o painel tem uma tela de Histórico de alterações, com filtro por período, tipo de ação e produto ou categoria.
- Os registros não podem ser editados nem apagados manualmente pelo painel.

### RN-39 — Ações somente por administradores
Somente uma conta ativa e autorizada pode consultar o cadastro administrativo, alterar produtos e categorias, enviar imagens, consultar a auditoria ou os alertas.

### RN-40 — Alertas de falha
Quando o sistema detectar uma falha de funcionamento (site fora do ar, banco de dados inacessível, falha de cópia de segurança) e a recuperação correspondente:

- o alerta aparece na tela de **Alertas** do painel, visível para os administradores; e
- um **e-mail** é enviado ao responsável pela loja. O endereço de destino é uma configuração do sistema, não fica gravado no código.

O mesmo problema não deve gerar e-mails repetidos enquanto continuar sem solução; um novo e-mail é enviado quando ele for resolvido.

**Prazo do aviso** (decisão do Kenzo em 22/12/2026): site fora do ar em cerca de 1 minuto; banco de dados ou cópia de segurança em até 1 hora.

### RN-44 — Sessão administrativa
A sessão de um administrador **expira após 2 horas sem atividade**. Depois disso, qualquer ação administrativa exige novo login, e o painel não mostra mais dados administrativos.

### RN-45 — Edição simultânea
Se duas contas editarem o mesmo produto ou a mesma categoria ao mesmo tempo, **vale a última gravação confirmada**. Cada gravação gera seu próprio registro de auditoria (RN-38), com os valores antes e depois, para que a alteração substituída possa ser consultada no Histórico.

## 7. Plataforma e compatibilidade

### RN-41 — Aparelhos e navegadores
O site deve funcionar em todos os aparelhos, com prioridade para **celulares e tablets**, e em todos os navegadores atuais, com prioridade para **Chrome, Brave e Edge**.

### RN-42 — Metas de qualidade
A loja aceita as metas iniciais dos requisitos não funcionais: páginas utilizáveis em até 3 s, 99,5% de disponibilidade mensal, cópia de segurança diária guardada por 30 dias e recuperação em até 8 horas.

Enquanto a hospedagem for grátis, os 3 s e os 99,5% são **objetivo, sem garantia** (decisão do Kenzo em 22/12/2026). As metas da cópia de segurança e da recuperação continuam valendo.

### RN-43 — Hospedagem
A loja fica na **Vercel, no plano grátis, sem VPS por enquanto**, no endereço `dogmaniamaringa.com.br` (decisão do Kenzo em 22/12/2026, [ADR-012](architecture/adrs/ADR-012-hospedagem-vercel.md)). O único gasto é o domínio.

### RN-46 — Identidade visual
A logo oficial é o arquivo [assets/marca/logo-dogmania.png](assets/marca/logo-dogmania.png): cabeça de cachorro em traço azul, "Dog" em amarelo, "mania" em azul e "Pet Shop" em amarelo. As cores da marca são o **azul-marinho** e o **amarelo** da logo.

Os banners do carrossel usam as **fotos do site anterior** (Unsplash, licença Unsplash, que permite uso comercial sem pedir autorização; créditos em `frontend/public/banners/CREDITOS.md`), com textos próprios da Dogmania e sem promoções que a loja não oferece. Não usar fotos ou marcas de terceiros sem licença. Cada foto tem descrição em texto para leitores de tela (decisão do Kenzo em 16/12/2026; antes eram ilustrações próprias).

### RN-47 — Carrossel da página inicial
O carrossel avança sozinho a cada 6 segundos. Quando o visitante interage (passa o ponteiro, toca, usa as setas, os indicadores ou o teclado), o avanço automático **pausa e depois retoma**. Quem preferir menos movimento no sistema não vê o avanço automático (RNF-30).

### RN-48 — Ordenação e paginação do catálogo
Definição da equipe técnica, por delegação da loja em 15/12/2026:

- A listagem pública começa ordenada pelos **mais recentes**. O visitante pode trocar para **menor preço**, **maior preço** ou **nome (A–Z)**.
- Cada página mostra **12 produtos**. Trocar de página preserva busca, categoria, subcategoria e ordenação, e tudo isso fica no endereço da página (RF-NAV-01).
- Uma ordenação ou página inválida no endereço volta para o padrão, sem erro para o visitante.

## 8. Taxonomia inicial de subcategorias

Lista pré-definida com que o sistema começa. Pode ser alterada pelos administradores conforme a RN-10.

| Categoria | Subcategorias |
| --- | --- |
| Cães | Ração; Petiscos e Ossos; Tapetes, Fraldas e Banheiros; Farmácia; Brinquedos; Coleiras, Guias e Peitorais; Beleza e Limpeza; Camas e Cobertores; Casas e Tocas; Acessórios de Alimentação; Acessórios de Transporte; Portões, Grades e Escadas; Roupas. |
| Gatos | Ração; Petiscos; Areias e Banheiros; Farmácia; Brinquedos e Arranhadores; Coleiras, Guias e Peitorais; Beleza e Limpeza; Camas e Cobertores; Casas e Tocas; Acessórios de Alimentação; Caixas de Transporte; Telas e Proteção. |
| Pássaros | Rações e Sementes; Petiscos e Frutas; Gaiolas e Viveiros; Brinquedos e Poleiros; Comedouros e Bebedouros; Higiene e Limpeza; Saúde e Suplementos; Acessórios de Transporte. |
| Peixes | Ração; Aquários e Beteiras; Filtros e Bombas; Decoração e Plantas; Substratos e Cascalhos; Iluminação e Aquecimento; Tratamento da Água; Saúde e Cuidados; Acessórios de Alimentação. |
| Outros Pets | Rações e Alimentos; Petiscos; Gaiolas, Cercados e Terrários; Camas, Tocas e Ninhos; Brinquedos e Exercício; Higiene e Forração; Comedouros e Bebedouros; Saúde e Suplementos; Acessórios de Transporte. |
| Rações | Ração para cães; Ração para gatos; Rações e Sementes para pássaros; Ração para peixes; Alimentos para outros pets; Petiscos e Ossos para cães; Petiscos para gatos; Petiscos para pássaros; Petiscos para outros pets. |
| Higiene | Shampoos e Condicionadores; Escovas e Pentes; Tapetes, Fraldas e Banheiros; Areias e Banheiros; Higiene Bucal; Limpeza de Ambientes; Higiene para pássaros; Tratamento da Água; Higiene e Forração para outros pets. |
| Brinquedos | Brinquedos para cães; Brinquedos e Arranhadores para gatos; Brinquedos e Poleiros para pássaros; Brinquedos e Exercício para outros pets. |

## 9. Decisões da loja (14/12/2026)

| # | Tema | Decisão | Regras |
| --- | --- | --- | --- |
| 1 | Limites do cadastro | Preço até R$ 500.000,00; descrição até 5.000 caracteres; selo até 30 | RN-07, RN-08, RN-13 |
| 2 | Categorias | Começam pré-definidas; admins podem criar, editar e excluir | RN-09, RN-10 |
| 3 | Estoque | Só À venda / Sem estoque, sem quantidade | RN-18 a RN-21 |
| 4 | Exclusão | Definitiva, sem arquivamento | RN-17 |
| 5 | Relacionados e destaques | Relacionados só da mesma categoria; destaques automáticos, os mais recentes | RN-29, RN-30 |
| 6 | Papéis | ADMIN e SUPER_ADMIN com as mesmas permissões, contas diferentes | RN-03 |
| 7 | Auditoria | Só admins veem; retenção de 2 semanas; com tela de consulta | RN-38 |
| 8 | Dados da loja | Sábado 08:30–12:30 (alterado em 28/12); endereço, CEP, telefones, WhatsApp e Instagram confirmados | RN-35 |
| 9 | Alertas | No painel e por e-mail ao responsável | RN-40 |
| 10 | Sala dos Agentes | Removida do escopo | — |
| 11 | Metas e compatibilidade | Metas atuais aceitas; prioridade Chrome, Brave, Edge, celular e tablet | RN-41, RN-42 |
| 12 | Horários (15/12, sábado revisto 28/12) | Segunda a sexta 08:30–19:00; sábado 08:30–12:30; domingo fechado | RN-35 |
| 13 | Identidade visual (15/12, revista 16/12) | Logo oficial no repositório; banners com as fotos do site anterior (Unsplash) | RN-46 |
| 14 | Carrossel (15/12) | Pausa na interação e retoma depois | RN-47 |
| 15 | Produto fora do catálogo (15/12) | Sem estoque ou excluído nunca aparece no site público; endereço direto mostra "não encontrado" | RN-19, RN-28 |
| 16 | Ordenação e paginação (15/12) | Delegado à equipe: mais recentes por padrão, 12 por página | RN-48 |
| 17 | Subcategorias (15/12) | Podem ser excluídas depois de mover seus produtos; gestão no painel principal | RN-10 |
| 18 | Sessão (15/12) | Expira após 2 horas sem atividade | RN-44 |
| 19 | Edição simultânea (15/12) | Vale a última gravação; auditoria guarda as duas | RN-45 |
| 20 | Classificação compartilhada (15/12) | Ligação automática entre subcategorias, definida pelo admin; produto cadastrado uma vez | RN-12 |
| 21 | Busca no Google (15/12) | Não é prioridade agora | ADR-001 |
| 22 | Hospedagem (22/12) | Vercel grátis, sem VPS; aviso de falha do banco e da cópia em até 1 hora; 3 s e 99,5% sem garantia | RN-40, RN-42, RN-43 |

### Fora do escopo
- Sala dos Agentes (visualização de atividade de agentes).
- Pedidos, pagamento, frete, reserva e controle de quantidade em estoque.
- Conta de cliente.

Se a loja quiser vender pelo próprio site no futuro, as regras de pedido, pagamento, entrega, cancelamento e devolução precisam ser definidas antes da implementação.
