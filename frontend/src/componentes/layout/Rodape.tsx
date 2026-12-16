/**
 * Rodapé com os dados oficiais da loja (F06, RN-35, RF-CLI-08). Tudo vem de GET /api/loja:
 * mudar um dado é mudar um só lugar (backend/src/dogmania/config/loja.py). Lote 1B.
 */
import { formatarWhatsapp, linkTelefone } from "../../catalogo/formatos";
import { useRecursoLoja } from "../../catalogo/useDadosLoja";
import { linkMapa, linkWhatsapp } from "../navegacao/linksDaLoja";
import type { DadosLoja } from "../navegacao/navegacaoApi";
import "./rodape.css";

const EXTERNO = { target: "_blank", rel: "noopener noreferrer" } as const;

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
  const { estado, recarregar } = useRecursoLoja();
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
        onClick={recarregar}
        aria-label="Tentar novamente carregar os contatos"
      >
        Tentar novamente
      </button>
    </div>
  );
}

function DadosDaLoja({ loja }: { loja: DadosLoja }) {
  const whatsapp = linkWhatsapp(loja);
  const instagram = linkInstagram(loja.link_instagram);
  const arroba = `@${loja.instagram.replace(/^@/, "")}`;
  return (
    <div className="container rodape__grade">
      <section aria-labelledby="rodape-loja">
        <h2 id="rodape-loja" className="rodape__titulo">
          {loja.nome}
        </h2>
        <address className="rodape__endereco">
          <a href={linkMapa(loja)} {...EXTERNO}>
            {loja.endereco}
          </a>
          <br />
          CEP {loja.cep}
        </address>
      </section>
      <section aria-labelledby="rodape-horarios">
        <h2 id="rodape-horarios" className="rodape__titulo">
          Horários
        </h2>
        <ul className="rodape__lista">
          {loja.horarios.map((h) => (
            <li key={h.dia}>{`${h.dia}: ${h.abre} às ${h.fecha}`}</li>
          ))}
          {loja.observacao_horarios ? <li>{loja.observacao_horarios}</li> : null}
        </ul>
      </section>
      <section aria-labelledby="rodape-contato">
        <h2 id="rodape-contato" className="rodape__titulo">
          Contato
        </h2>
        <ul className="rodape__lista">
          {loja.telefones.map((telefone) => {
            const tel = linkTelefone(telefone);
            return <li key={telefone}>{tel ? <a href={tel}>{telefone}</a> : telefone}</li>;
          })}
          {whatsapp ? (
            <li>
              <a href={whatsapp} {...EXTERNO}>
                WhatsApp {formatarWhatsapp(loja.whatsapp)}
              </a>
            </li>
          ) : null}
          <li>
            {instagram ? (
              <a href={instagram} {...EXTERNO}>
                Instagram {arroba}
              </a>
            ) : (
              <span>{arroba}</span>
            )}
          </li>
        </ul>
      </section>
    </div>
  );
}
