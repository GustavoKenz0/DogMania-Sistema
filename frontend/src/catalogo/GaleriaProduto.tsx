import { useEffect, useState } from "react";
import type { ProdutoDetalhe } from "./catalogoApi";
import { ImagemProduto } from "./ImagemProduto";

/**
 * Fotos na página do produto (RN-14, ADR-013). A principal vem primeiro; as miniaturas só são
 * pedidas depois que a página carregou, para não disputar a rede com ela (RNF-05).
 */
export function GaleriaProduto({ produto }: { produto: ProdutoDetalhe }) {
  const fotos = [produto.imagem_url, ...produto.fotos_extras];
  const [atual, setAtual] = useState(0);
  const [principalPronta, setPrincipalPronta] = useState(false);

  // Se a principal demorar ou falhar, as outras não ficam presas a ela.
  useEffect(() => {
    const relogio = window.setTimeout(() => setPrincipalPronta(true), 4000);
    return () => window.clearTimeout(relogio);
  }, []);

  const src = fotos[atual] ?? "";
  return (
    <div className="produto__galeria">
      <figure className="produto__foto">
        <ImagemProduto
          key={src}
          src={src}
          alt={atual === 0 ? produto.nome : `${produto.nome}, foto ${atual + 1}`}
          className="produto__imagem"
          prioridade
          aoTerminar={() => setPrincipalPronta(true)}
        />
        {produto.selo ? <span className="selo-produto">{produto.selo}</span> : null}
      </figure>
      {fotos.length > 1 ? (
        <ul className="produto__miniaturas" aria-label="Fotos do produto">
          {fotos.map((foto, i) => (
            <li key={foto || i}>
              <button
                type="button"
                className="produto__miniatura"
                aria-label={`Ver foto ${i + 1} de ${fotos.length}`}
                aria-pressed={i === atual}
                onClick={() => setAtual(i)}
              >
                {principalPronta && foto ? (
                  <img src={foto} alt="" width={72} height={72} decoding="async" referrerPolicy="no-referrer" />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
