import type { ComponentType } from "react";

const CHAVE = "dogmania:painel-recarregado";

interface Opcoes {
  armazenamento: Storage;
  recarregar: () => void;
  /** Componente mostrado quando o pacote do painel não carrega nem depois de recarregar. */
  reserva: ComponentType;
}

/**
 * Carrega o pacote do painel sob demanda (React.lazy). Depois de uma publicação nova, uma aba aberta
 * antes pede um arquivo com hash que não existe mais; nesse caso recarrega a página uma única vez
 * (marca no sessionStorage) para buscar a versão nova. Se falhar de novo, ou sem sessionStorage,
 * mostra a reserva em vez de tela em branco ou recarga em laço.
 */
export async function importarComRecarga<T extends { default: ComponentType }>(
  importar: () => Promise<T>,
  { armazenamento, recarregar, reserva }: Opcoes,
): Promise<T | { default: ComponentType }> {
  try {
    const modulo = await importar();
    try {
      armazenamento.removeItem(CHAVE);
    } catch {
      // Sem sessionStorage: nada a limpar.
    }
    return modulo;
  } catch {
    let jaRecarregou: boolean;
    try {
      jaRecarregou = armazenamento.getItem(CHAVE) !== null;
      if (!jaRecarregou) armazenamento.setItem(CHAVE, "1");
    } catch {
      jaRecarregou = true;
    }
    if (jaRecarregou) return { default: reserva };
    recarregar();
    return new Promise<never>(() => {});
  }
}
