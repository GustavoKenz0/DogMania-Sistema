import { useState } from "react";

interface Props {
  src: string;
  alt: string;
  className?: string;
  prioridade?: boolean;
  /** Carregou ou falhou. */
  aoTerminar?: () => void;
}

/** Imagem do produto; se o endereço falhar, mostra um aviso e a tela continua utilizável (F05). */
export function ImagemProduto({ src, alt, className = "", prioridade = false, aoTerminar }: Props) {
  const [falhou, setFalhou] = useState(false);
  // Endereço vazio: a loja guardou uma imagem inválida (ADR-008).
  if (falhou || !src) {
    return (
      // Aviso visual; o nome do produto já identifica o item para o leitor de tela.
      <div className={`imagem-produto imagem-produto--falha ${className}`} aria-hidden="true">
        <span>Imagem indisponível</span>
      </div>
    );
  }
  return (
    <img
      className={`imagem-produto ${className}`}
      src={src}
      alt={alt}
      width={400}
      height={400}
      loading={prioridade ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={aoTerminar}
      onError={() => {
        setFalhou(true);
        aoTerminar?.();
      }}
    />
  );
}
