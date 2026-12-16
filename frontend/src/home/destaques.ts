/** Regras de apresentação dos destaques da home (F01, RN-30). */

export const LIMITE_DESTAQUES = 4;

/**
 * O servidor já escolhe os À venda mais recentes, do mais novo ao mais antigo (RN-30, Lote 1B).
 * A tela só garante o limite de 4 e que nenhum item se repita, mantendo a ordem recebida.
 */
export function escolherDestaques<T extends { id: string }>(itens: readonly T[], limite = LIMITE_DESTAQUES): T[] {
  const vistos = new Set<string>();
  const escolhidos: T[] = [];
  for (const item of itens) {
    if (escolhidos.length >= limite) break;
    if (vistos.has(item.id)) continue;
    vistos.add(item.id);
    escolhidos.push(item);
  }
  return escolhidos;
}

const PRECO_CONTRATO = /^(\d{1,6})(?:\.(\d{1,2}))?$/;

/** "1234.5" → "R$ 1.234,50", sem passar por número de ponto flutuante (RN-08). */
export function formatarPreco(preco: string): string {
  const partes = PRECO_CONTRATO.exec(preco.trim());
  if (!partes) return "Preço a confirmar";
  const inteiro = (partes[1] ?? "0").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const centavos = (partes[2] ?? "").padEnd(2, "0");
  return `R$ ${inteiro},${centavos}`;
}
