/**
 * Rodapé com os dados oficiais da loja (F06, RN-35, RF-CLI-08). Tudo vem de GET /api/loja:
 * mudar um dado é mudar um só lugar (backend/src/dogmania/config/loja.py). Lote 1B.
 */
import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { NavLink } from "react-router-dom";
import { formatarWhatsapp, linkTelefone } from "../../catalogo/formatos";
import { Icone } from "../icones/Icone";
import { useRecursoLoja } from "./ProvedorLoja";
import { linkMapa, linkWhatsapp } from "../navegacao/linksDaLoja";
import type { DadosLoja } from "../navegacao/navegacaoApi";
import "./rodape.css";

const EXTERNO = { target: "_blank", rel: "noopener noreferrer" } as const;

/** Anúncios da nova tentativa (WCAG 4.1.3): só depois de um clique, nunca na carga inicial. */
const ANUNCIO_CARREGANDO = "Carregando os contatos da loja…";
const ANUNCIO_SUCESSO = "Contatos da loja carregados.";
const ANUNCIO_FALHA = "Não foi possível carregar os contatos da loja agora.";

function linkInstagram(link: string): string | null {
  try {
    const url = new URL(link);
    const confiavel = url.protocol === "https:" && /(^|\.)instagram\.com$/.test(url.hostname);
    return confiavel ? link : null;
  } catch {
    return null;
  }
}

export function Rodape() {
  const { estado, atualizar, pendente } = useRecursoLoja();
  const [anuncio, setAnuncio] = useState("");
  const tentando = useRef(false);
  const botaoTinhaFoco = useRef(false);
  const contatos = useRef<HTMLDivElement>(null);

  // Nova tentativa com `atualizar`: o aviso de falha (e o botão, com o foco) fica no lugar
  // enquanto relê. Só o resultado de uma tentativa pedida aqui é anunciado.
  function tentarDeNovo(evento: MouseEvent<HTMLButtonElement>) {
    if (pendente) return;
    tentando.current = true;
    botaoTinhaFoco.current = document.activeElement === evento.currentTarget;
    setAnuncio(ANUNCIO_CARREGANDO);
    atualizar();
  }

  useEffect(() => {
    if (!tentando.current || pendente) return;
    tentando.current = false;
    const deuCerto = estado.tipo === "sucesso";
    setAnuncio(deuCerto ? ANUNCIO_SUCESSO : ANUNCIO_FALHA);
    // O botão sumiu com os dados novos: o foco vai para o bloco dos contatos, não para o body.
    const ativo = document.activeElement;
    if (deuCerto && botaoTinhaFoco.current && (!ativo || ativo === document.body)) {
      contatos.current?.focus();
    }
    botaoTinhaFoco.current = false;
  }, [pendente, estado]);

  return (
    <>
      {/* Só esta linha é região viva; o rodapé em si não é (nada repetido a cada página). */}
      <p role="status" aria-live="polite" className="visualmente-oculto">
        {anuncio}
      </p>
      <div
        ref={contatos}
        role="group"
        aria-label="Contatos da loja"
        tabIndex={-1}
        className="rodape__contatos"
      >
        <ContatosDaLoja estado={estado} tentarDeNovo={tentarDeNovo} relendo={pendente} />
      </div>
      {/* Fora dos estados da carga: o link da política aparece sempre, mesmo sem os dados da loja. */}
      <div className="rodape__base">
        <div className="container rodape__base-conteudo">
          {estado.tipo === "sucesso" ? <p>{`© ${new Date().getFullYear()} ${estado.dados.nome}`}</p> : null}
          <NavLink to="/politica-de-privacidade" className="rodape__link rodape__politica">
            Política de privacidade
          </NavLink>
        </div>
      </div>
    </>
  );
}

interface PropsContatos {
  estado: ReturnType<typeof useRecursoLoja>["estado"];
  tentarDeNovo: (evento: MouseEvent<HTMLButtonElement>) => void;
  /** Releitura em andamento: o botão fica (com o foco), mas não aceita outro clique. */
  relendo: boolean;
}

function ContatosDaLoja({ estado, tentarDeNovo, relendo }: PropsContatos) {
  if (estado.tipo === "sucesso") return <DadosDaLoja loja={estado.dados} />;
  if (estado.tipo === "carregando") {
    return <p className="container rodape__aviso">Carregando os contatos da loja…</p>;
  }
  // Rodapé aparece em toda página: sem role="alert", para não interromper o leitor de tela.
  return (
    <div className="container rodape__aviso">
      <p>Não foi possível carregar os contatos da loja agora.</p>
      <button
        type="button"
        className="botao botao--secundario"
        onClick={tentarDeNovo}
        aria-disabled={relendo || undefined}
        aria-label="Tentar novamente carregar os contatos"
      >
        Tentar novamente
      </button>
    </div>
  );
}

/** Quatro colunas no fundo azul, como no site anterior; os dados continuam vindo só de GET /api/loja. */
function DadosDaLoja({ loja }: { loja: DadosLoja }) {
  const whatsapp = linkWhatsapp(loja);
  const instagram = linkInstagram(loja.link_instagram);
  const arroba = `@${loja.instagram.replace(/^@/, "")}`;
  return (
    <div className="container rodape__grade">
      <section aria-labelledby="rodape-loja">
        <h2 id="rodape-loja" className="rodape__titulo">
          <Icone nome="local" tamanho={16} className="rodape__icone" />
          Encontre a loja
        </h2>
        <address className="rodape__texto rodape__endereco">
          {loja.endereco}
          <br />
          CEP {loja.cep}
        </address>
        <a href={linkMapa(loja)} className="rodape__link rodape__link--destaque" {...EXTERNO}>
          Ver rota no mapa
          <span className="visualmente-oculto">: {loja.endereco} (abre em nova aba)</span>
          <Icone nome="setaDiagonal" tamanho={14} />
        </a>
      </section>
      <section aria-labelledby="rodape-horarios">
        <h2 id="rodape-horarios" className="rodape__titulo">
          <Icone nome="relogio" tamanho={16} className="rodape__icone" />
          Horário de funcionamento
        </h2>
        <dl className="rodape__texto rodape__horarios">
          {loja.horarios.map((h) => (
            <div key={h.dia}>
              <dt>{h.dia}</dt>
              <dd>{`${h.abre}–${h.fecha}`}</dd>
            </div>
          ))}
        </dl>
        {loja.observacao_horarios ? <p className="rodape__texto">{loja.observacao_horarios}</p> : null}
      </section>
      <section aria-labelledby="rodape-contato">
        <h2 id="rodape-contato" className="rodape__titulo">
          <Icone nome="telefone" tamanho={16} className="rodape__icone" />
          Fale com a Dogmania
        </h2>
        <ul className="rodape__lista">
          {loja.telefones.map((telefone) => {
            const tel = linkTelefone(telefone);
            return (
              <li key={telefone}>
                {tel ? (
                  <a href={tel} className="rodape__link">
                    {telefone}
                  </a>
                ) : (
                  telefone
                )}
              </li>
            );
          })}
          {whatsapp ? (
            <li>
              <a href={whatsapp} className="rodape__link rodape__link--destaque" {...EXTERNO}>
                <Icone nome="conversa" tamanho={16} />
                WhatsApp · {formatarWhatsapp(loja.whatsapp)}
                <span className="visualmente-oculto"> (abre em nova aba)</span>
              </a>
            </li>
          ) : null}
        </ul>
      </section>
      <section aria-labelledby="rodape-social">
        <h2 id="rodape-social" className="rodape__titulo">
          Acompanhe
        </h2>
        <p className="rodape__texto">Novidades e dicas para o seu pet.</p>
        {instagram ? (
          <a href={instagram} className="rodape__link rodape__link--destaque" {...EXTERNO}>
            <Icone nome="instagram" tamanho={16} />
            {arroba}
            <span className="visualmente-oculto"> no Instagram (abre em nova aba)</span>
          </a>
        ) : (
          <span className="rodape__texto">{arroba}</span>
        )}
      </section>
    </div>
  );
}
