import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface Props {
  children: ReactNode;
}

/**
 * Esqueleto comum das páginas. O cabeçalho com busca e categorias é do Lote 1D (F02);
 * o rodapé com os dados oficiais da loja (GET /api/loja) é do Lote 1B (F06).
 */
export function Layout({ children }: Props) {
  return (
    <div className="pagina">
      <a className="pular-para-conteudo" href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className="cabecalho">
        <div className="container cabecalho__conteudo">
          <Link to="/" className="marca">
            Dogmania <span className="marca__complemento">Pet Shop</span>
          </Link>
        </div>
      </header>
      <main id="conteudo" className="container conteudo" tabIndex={-1}>
        {children}
      </main>
      <footer className="rodape">
        <div className="container">
          <p>Dogmania Pet Shop · Maringá/PR</p>
        </div>
      </footer>
    </div>
  );
}
