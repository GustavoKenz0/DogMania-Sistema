import type { ReactNode } from "react";

/** Atributos que ligam o controle ao rótulo, à ajuda e ao erro (WCAG 1.3.1, 3.3.1). */
export interface AtributosControle {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
}

interface Props {
  id: string;
  rotulo: string;
  erro?: string;
  ajuda?: ReactNode;
  children: (atributos: AtributosControle) => ReactNode;
}

/**
 * Campo com rótulo visível, ajuda e erro (mesmas classes de `admin/Campo.tsx`), para
 * qualquer controle: input, textarea ou select.
 */
export function CampoRotulado({ id, rotulo, erro, ajuda, children }: Props) {
  const idAjuda = `${id}-ajuda`;
  const idErro = `${id}-erro`;
  const descritores = [erro ? idErro : null, ajuda ? idAjuda : null].filter(Boolean).join(" ");
  return (
    <div className="campo">
      <label className="campo__rotulo" htmlFor={id}>
        {rotulo}
      </label>
      {children({
        id,
        "aria-invalid": erro ? true : undefined,
        "aria-describedby": descritores || undefined,
      })}
      {erro ? (
        <p id={idErro} className="campo__erro">
          {erro}
        </p>
      ) : null}
      {ajuda ? (
        <p id={idAjuda} className="campo__ajuda">
          {ajuda}
        </p>
      ) : null}
    </div>
  );
}
