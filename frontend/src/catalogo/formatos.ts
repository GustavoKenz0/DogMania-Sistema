/** Formatos de exibição do catálogo e do rodapé (F04, F06). Sem números de ponto flutuante. */

/** "1299.9" → "R$ 1.299,90". Trabalha no texto decimal do contrato (RN-08: sem arredondar). */
export function formatarPreco(preco: string): string {
  const [inteiro = "0", centavos = ""] = preco.trim().split(".");
  const semZeros = inteiro.replace(/^0+(?=\d)/, "");
  const comMilhar = semZeros.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${comMilhar},${centavos.padEnd(2, "0").slice(0, 2)}`;
}

/** "554499865542" → "+55 44 9986-5542" (forma usada na RN-35). */
export function formatarWhatsapp(digitos: string): string {
  const d = digitos.replace(/\D/g, "");
  if (d.length < 12) return d;
  const numero = d.slice(4);
  return `+${d.slice(0, 2)} ${d.slice(2, 4)} ${numero.slice(0, -4)}-${numero.slice(-4)}`;
}

/** Telefone do Brasil para link de chamada; sem DDD + número válido, não há link. */
export function linkTelefone(telefone: string): string | null {
  let d = telefone.replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  return /^\d{10,11}$/.test(d) ? `tel:+55${d}` : null;
}
