import { useEffect, useRef, useSyncExternalStore } from "react";

function assinarVisibilidade(aoMudar: () => void): () => void {
  document.addEventListener("visibilitychange", aoMudar);
  return () => document.removeEventListener("visibilitychange", aoMudar);
}

const abaOculta = () => document.hidden;

/**
 * Chama `atualizar` a cada `intervaloMs` enquanto a página está montada e a aba visível
 * (RF-COM-04). Um relógio de cada vez, e só quando não há pedido em andamento (`ocupado`):
 * o intervalo conta a partir do fim do pedido anterior, então nunca há dois ao mesmo tempo.
 * Com a aba oculta não há relógio; ao voltar, relê na hora se o intervalo já passou, ou
 * espera só o que falta. Normalmente `atualizar` e `ocupado` vêm do `useRecurso`
 * (`atualizar` e `pendente`), que mantém os dados na tela durante a releitura.
 */
export function useAtualizacaoPeriodica(
  atualizar: () => void,
  ocupado: boolean,
  intervaloMs: number,
): void {
  const atual = useRef(atualizar);
  useEffect(() => {
    atual.current = atualizar;
  });

  const oculta = useSyncExternalStore(
    assinarVisibilidade,
    abaOculta,
    () => false,
  );

  // Momento em que o último pedido terminou (ou da montagem, se não havia pedido).
  const ultimaVez = useRef(0);
  useEffect(() => {
    if (!ocupado) ultimaVez.current = Date.now();
  }, [ocupado]);

  useEffect(() => {
    if (ocupado || oculta) return;
    const passou = Date.now() - ultimaVez.current;
    const relogio = setTimeout(
      () => atual.current(),
      Math.max(0, intervaloMs - passou),
    );
    return () => clearTimeout(relogio);
  }, [ocupado, oculta, intervaloMs]);
}
