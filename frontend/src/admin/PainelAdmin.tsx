import { useState } from "react";
import { Link } from "react-router-dom";
import { ROTULO_PAPEL } from "./sessaoApi";
import type { SessaoAdmin } from "./sessaoApi";

interface Props {
  sessao: SessaoAdmin;
  aoSair: (csrf: string) => Promise<void>;
}

/**
 * Painel principal (RF-ADM-02/03). As seções de produtos, categorias, histórico e alertas
 * entram aqui nos Lotes 1C, 2A, 2B, 2C e 3, sempre dentro da área protegida.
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
          <h1 id="titulo-painel">Painel da loja</h1>
          <p className="painel__conta">
            Conectado como: <strong>{ROTULO_PAPEL[sessao.papel]}</strong> ({sessao.papel})
          </p>
        </div>
        <div className="painel__acoes">
          <Link to="/" className="botao botao--secundario">
            Ver loja
          </Link>
          <button type="button" className="botao" onClick={sair} disabled={saindo}>
            {saindo ? "Saindo…" : "Sair"}
          </button>
        </div>
      </div>
      {falha ? (
        <p className="mensagem-erro" role="alert">
          Não foi possível sair agora. Sua sessão continua aberta; tente de novo.
        </p>
      ) : null}
      <nav aria-label="Seções do painel">
        <ul className="painel__secoes">
          <li>
            <Link to="/dogmania-painel/categorias" className="botao botao--secundario">
              Categorias e subcategorias
            </Link>
          </li>
        </ul>
      </nav>
      <p>Produtos, histórico e alertas aparecem aqui nas próximas entregas.</p>
    </section>
  );
}
