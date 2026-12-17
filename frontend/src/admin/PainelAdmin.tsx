import { useState } from "react";
import { Link } from "react-router-dom";
import { Icone } from "../componentes/icones/Icone";
import { ListaProdutosAdmin } from "./produtos/lista/ListaProdutosAdmin";
import { ROTULO_PAPEL } from "./sessaoApi";
import type { SessaoAdmin } from "./sessaoApi";

interface Props {
  sessao: SessaoAdmin;
  aoSair: (csrf: string) => Promise<void>;
}

/** Atalhos do painel principal; as telas de destino são dos Lotes 1C, 2B, 2C e 3. */
const SECOES = [
  {
    rotulo: "Novo produto",
    destino: "/dogmania-painel/produtos/novo",
    principal: true,
  },
  {
    rotulo: "Categorias e subcategorias",
    destino: "/dogmania-painel/categorias",
    principal: false,
  },
  {
    rotulo: "Histórico",
    destino: "/dogmania-painel/historico",
    principal: false,
  },
  { rotulo: "Alertas", destino: "/dogmania-painel/alertas", principal: false },
];

/**
 * Painel principal (RF-ADM-02/03): cabeçalho da sessão, atalhos para as outras telas e a
 * lista de produtos (F08), sempre dentro da área protegida.
 */
export function PainelAdmin({ sessao, aoSair }: Props) {
  const [saindo, setSaindo] = useState(false);
  const [falha, setFalha] = useState(false);

  async function sair() {
    setSaindo(true);
    setFalha(false);
    try {
      await aoSair(sessao.csrf_token);
    } catch {
      setFalha(true);
      setSaindo(false);
    }
  }

  return (
    <section aria-labelledby="titulo-painel">
      <div className="painel__topo">
        <div>
          <p className="sobretitulo">Sua loja em dia</p>
          <h1 id="titulo-painel">Painel da loja</h1>
          <p className="painel__apoio">
            Cadastre novidades e atualize o que seus clientes encontram na loja.
          </p>
          <p className="painel__conta">
            Conectado como: <strong>{ROTULO_PAPEL[sessao.papel]}</strong> (
            {sessao.papel})
          </p>
        </div>
        <div className="painel__acoes">
          <Link to="/" className="botao botao--secundario">
            <Icone nome="casa" tamanho={16} />
            Ver loja
          </Link>
          <button
            type="button"
            className="botao botao--secundario painel__sair"
            onClick={sair}
            disabled={saindo}
          >
            {saindo ? "Saindo…" : "Sair"}
          </button>
        </div>
      </div>
      {falha ? (
        <p className="mensagem-erro" role="alert">
          Não foi possível sair agora. Sua sessão continua aberta; tente de
          novo.
        </p>
      ) : null}
      <nav aria-label="Seções do painel">
        <ul className="painel__secoes">
          {SECOES.map((secao) => (
            <li key={secao.destino}>
              <Link
                to={secao.destino}
                className={
                  secao.principal ? "botao" : "botao botao--secundario"
                }
              >
                {secao.rotulo}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <ListaProdutosAdmin />
    </section>
  );
}
