import { useEffect, useRef } from "react";
import { canalCatalogo } from "./canalCatalogo";
import type { TipoMudanca } from "./canalCatalogo";

/**
 * Chama `aoMudar` quando chega um aviso de mudança confirmada do tipo informado, nesta aba ou em outra
 * (RF-COM-04). Normalmente `aoMudar` é o `recarregar` do `useRecurso`.
 */
export function useMudancasCatalogo(tipo: TipoMudanca, aoMudar: () => void): void {
  const atual = useRef(aoMudar);
  useEffect(() => {
    atual.current = aoMudar;
  });
  useEffect(
    () =>
      canalCatalogo().ouvir((recebido) => {
        if (recebido === tipo) atual.current();
      }),
    [tipo],
  );
}
