import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import "./politica.css";

const TITULO_DA_ABA = "Política de privacidade — Dogmania Pet Shop";

/**
 * O que falta a loja decidir (RNF-17, RNF-18). Não preencher sem confirmação da loja: o controle de
 * cada item, com a origem no sistema, está em docs/backlog/user-stories/US-L4-politica-de-privacidade.md.
 * Com a lista resolvida, remova esta seção e o aviso de versão preliminar.
 */
const PENDENCIAS = [
  "Razão social e CNPJ da empresa responsável pelo tratamento dos dados.",
  "Canal para pedidos sobre dados pessoais e quem responde por eles.",
  "Quem, na loja, pode consultar os dados descritos nesta página.",
  "Base legal de cada uso de dados descrito nesta página.",
  "Prazos de guarda dos registros técnicos, dos dados de acesso ao painel, do registro de alterações e das conversas de atendimento.",
  "Fornecedores de hospedagem, de e-mail e de cópias de segurança, e se algum deles trata dados fora do Brasil.",
  "Data de início de validade desta política.",
];

/**
 * Descreve só o que o sistema faz hoje. Mudou cookie, log, formulário, integração ou dado guardado:
 * atualize este texto junto.
 */
export function PoliticaPrivacidade() {
  const titulo = useRef<HTMLHeadingElement>(null);
  const { key } = useLocation();
  const navegacao = useNavigationType();

  useEffect(() => {
    const anterior = document.title;
    document.title = TITULO_DA_ABA;
    return () => {
      document.title = anterior;
    };
  }, []);

  // O link fica no fim da página: sem isto, quem chega por ele continuaria vendo o rodapé.
  // Em acesso direto ou ao voltar ("POP"), a posição e o foco são do navegador.
  useEffect(() => {
    if (navegacao === "POP") return;
    window.scrollTo(0, 0);
    titulo.current?.focus({ preventScroll: true });
  }, [key, navegacao]);

  return (
    <article className="politica" aria-labelledby="titulo-pagina">
      <h1 id="titulo-pagina" ref={titulo} tabIndex={-1}>
        Política de privacidade
      </h1>
      <p>
        Esta página explica quais dados pessoais o site da Dogmania Pet Shop trata, para que eles servem e quais são
        os seus direitos.
      </p>
      <p className="aviso" role="note">
        <strong>Versão preliminar.</strong> O texto descreve como o site funciona hoje, mas a loja ainda precisa definir
        os itens listados no <a href="#pendencias">fim desta página</a>.
      </p>

      <h2>Navegação no catálogo</h2>
      <p>
        Você pode ver o catálogo e falar com a loja sem criar conta. O site não pede nome, e-mail, telefone, documento
        ou dados de pagamento dos clientes, e não registra pedidos.
      </p>
      <p>Quando você usa o site, o servidor gera registros técnicos, que podem conter:</p>
      <ul>
        <li>o endereço IP da sua conexão;</li>
        <li>a data, a hora e o endereço consultado no serviço do catálogo, com os filtros escolhidos;</li>
        <li>o termo digitado na busca, que faz parte desse endereço;</li>
        <li>o resultado da consulta e, em caso de erro, informações técnicas, como o navegador usado.</li>
      </ul>
      <p>
        Esses registros servem para acompanhar o funcionamento do site e investigar falhas. Evite digitar dados pessoais
        no campo de busca.
      </p>

      <h2>Contato pelo WhatsApp e outros sites</h2>
      <p>
        Os botões de WhatsApp abrem uma conversa com a loja. Quando você parte de um produto, a mensagem já vem com o
        nome e o preço dele e, na página do produto, também com a categoria. Você pode mudar o texto e só envia se
        quiser. O site não recebe nem guarda a conversa, que acontece no WhatsApp.
      </p>
      <p>
        Os links para WhatsApp, Instagram e Google Maps só abrem quando você os escolhe. A partir daí, valem as
        políticas de privacidade desses serviços.
      </p>
      <p>
        Algumas fotos de produtos podem ser carregadas diretamente de outros sites. Nesse caso, o servidor que hospeda a
        foto recebe dados comuns de conexão, como o seu endereço IP e o endereço do site da Dogmania.
      </p>

      <h2>Cookies e armazenamento no navegador</h2>
      <p>
        As páginas públicas não gravam cookies e não usam ferramentas de publicidade nem de análise de audiência.
      </p>
      <p>
        O único cookie do sistema é o <code>dogmania_sessao</code>, usado para manter conectada a equipe que entra no
        painel administrativo. Ele é necessário para esse acesso, e a sessão termina no servidor após 2 horas sem
        atividade. Em navegadores sem um recurso mais novo de comunicação entre abas, o painel também grava no
        armazenamento local um aviso técnico de que o catálogo mudou, sem dados pessoais.
      </p>

      <h2>Contas da equipe da loja</h2>
      <p>Para quem administra o catálogo, o sistema trata:</p>
      <ul>
        <li>o e-mail, o tipo de conta e a senha, que é guardada em formato que não permite a leitura direta;</li>
        <li>as datas de início, último uso e fim das sessões, e os pedidos de recuperação de senha;</li>
        <li>
          o endereço IP nas tentativas de entrada e nos pedidos de recuperação de senha, e o e-mail informado nas
          tentativas de entrada, para limitar repetições;
        </li>
        <li>
          o registro das alterações em categorias e subcategorias, com a conta responsável, a data e os valores antes e
          depois;
        </li>
        <li>registros de erro do servidor, que podem conter dados da conta, como o e-mail.</li>
      </ul>
      <p>A recuperação de senha é enviada por e-mail, com um link de uso único que vale por 30 minutos.</p>

      <h2>Seus direitos</h2>
      <p>
        A Lei Geral de Proteção de Dados (Lei nº 13.709/2018) permite que você peça, entre outros direitos e nas
        condições previstas na lei:
      </p>
      <ul>
        <li>a confirmação de que seus dados são tratados e o acesso a eles;</li>
        <li>a correção de dados incompletos, inexatos ou desatualizados;</li>
        <li>a anonimização, o bloqueio ou a eliminação de dados desnecessários, excessivos ou tratados em desacordo com a lei;</li>
        <li>informações sobre com quem os dados foram compartilhados.</li>
      </ul>
      <p>Você também pode apresentar uma reclamação à Agência Nacional de Proteção de Dados (ANPD).</p>

      <section id="pendencias" className="politica__pendencias" aria-labelledby="titulo-pendencias" tabIndex={-1}>
        <h2 id="titulo-pendencias">O que a loja ainda precisa definir</h2>
        <p>Estas informações ainda não foram confirmadas e, por isso, não aparecem no texto acima:</p>
        <ul>
          {PENDENCIAS.map((pendencia) => (
            <li key={pendencia}>{pendencia}</li>
          ))}
        </ul>
      </section>
    </article>
  );
}
