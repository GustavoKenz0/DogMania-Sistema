interface Props {
  titulo: string;
  lote: string;
}

/** Marcador das rotas do Lote 0; cada lote substitui o seu pela página real. */
export function EmConstrucao({ titulo, lote }: Props) {
  return (
    <section aria-labelledby="titulo-pagina">
      <h1 id="titulo-pagina">{titulo}</h1>
      <p>Esta página chega no {lote}.</p>
    </section>
  );
}
