import type { ReactNode } from "react";
import { CAMINHO_LOGO } from "../componentes/navegacao/Cabecalho";
import "./admin.css";

interface Props {
  children: ReactNode;
}

/**
 * Moldura do painel (/dogmania-painel), separada do site público como no painel do site anterior:
 * cabeçalho próprio com a marca, fundo cinza-claro e conteúdo em cartões brancos.
 * O botão de sair e o link para a loja ficam no painel, que conhece a sessão.
 */
export function LayoutAdmin({ children }: Props) {
  return (
    <div className="admin">
      <a className="pular-para-conteudo" href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className="admin-cabecalho">
        <div className="container admin-cabecalho__conteudo">
          <img
            className="admin-cabecalho__logo"
            src={CAMINHO_LOGO}
            alt="Dogmania Pet Shop"
            width={480}
            height={317}
          />
          <p className="admin-cabecalho__titulo">Painel administrativo</p>
        </div>
      </header>
      <main id="conteudo" className="container admin__conteudo" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
