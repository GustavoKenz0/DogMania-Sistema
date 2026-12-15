import { Link } from "react-router-dom";

export function NaoEncontrada() {
  return (
    <section aria-labelledby="titulo-pagina">
      <h1 id="titulo-pagina">Página não encontrada</h1>
      <p>O endereço pode ter mudado ou o produto não está mais no catálogo.</p>
      <Link to="/" className="botao">
        Voltar para a página inicial
      </Link>
    </section>
  );
}
