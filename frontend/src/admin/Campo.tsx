import { useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  rotulo: string;
  erro?: string;
  /** Algo ao lado do campo, como o botão de mostrar a senha. */
  acessorio?: ReactNode;
}

/** Campo com rótulo visível e erro ligado por aria-describedby (product-design, WCAG AA). */
export function Campo({ rotulo, erro, acessorio, ...entrada }: Props) {
  const id = useId();
  const idErro = `${id}-erro`;
  return (
    <div className="campo">
      <label className="campo__rotulo" htmlFor={id}>
        {rotulo}
      </label>
      <div className="campo__linha">
        <input
          id={id}
          className="campo__entrada"
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? idErro : undefined}
          {...entrada}
        />
        {acessorio}
      </div>
      {erro ? (
        <p id={idErro} className="campo__erro">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
