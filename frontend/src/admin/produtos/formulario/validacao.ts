/**
 * Validação do produto na tela (F09, RF-ADM-08), igual à do servidor: limites do contrato
 * (`ProdutoEntrada` em docs/api/openapi-v0.json) e de backend/src/dogmania/domain/valores.py.
 * A tela só adianta o aviso; quem decide é o servidor.
 */

export const LIMITES = {
  nomeMin: 2,
  nomeMax: 150, // RN-06
  descricaoMax: 5000, // RN-07
  seloMax: 30, // RN-13
  urlMax: 2048, // RF-ADM-08
} as const;

/** Inteiro e centavos do preço máximo, R$ 500.000,00 (RN-08). */
const PRECO_MAXIMO_INTEIRO = 500000;

/** Tamanho como o Python conta (pontos de código): um emoji vale 1, não 2. */
export function comprimento(texto: string): number {
  return [...texto].length;
}

function milhar(n: number): string {
  return n.toLocaleString("pt-BR");
}

export function validarNome(nome: string): string | undefined {
  const tamanho = comprimento(nome.trim());
  if (tamanho === 0) return "Informe o nome do produto.";
  if (tamanho < LIMITES.nomeMin) return `O nome precisa ter pelo menos ${LIMITES.nomeMin} caracteres.`;
  if (tamanho > LIMITES.nomeMax) return `O nome pode ter no máximo ${LIMITES.nomeMax} caracteres.`;
  return undefined;
}

export function validarDescricao(descricao: string): string | undefined {
  const tamanho = comprimento(descricao.trim());
  if (tamanho === 0) return "Informe a descrição do produto.";
  if (tamanho > LIMITES.descricaoMax) {
    return `A descrição pode ter no máximo ${milhar(LIMITES.descricaoMax)} caracteres.`;
  }
  return undefined;
}

export function validarSelo(selo: string): string | undefined {
  if (comprimento(selo.trim()) > LIMITES.seloMax) {
    return `O selo pode ter no máximo ${LIMITES.seloMax} caracteres.`;
  }
  return undefined;
}

export type ResultadoPreco = { ok: true; valor: string } | { ok: false; erro: string };

const ERRO_FORMATO = "Informe o preço em reais, por exemplo 199,90.";
/**
 * "1.234,56" ou "1234,56": vírgula decimal e ponto opcional de milhar em grupos de 3. O primeiro
 * grupo de milhar começa de 1 a 9: "0.500,00" não é milhar e é recusado.
 */
const COM_VIRGULA = /^([1-9]\d{0,2}(?:\.\d{3})+|\d+),(\d+)$/;
/**
 * "1.234" ou "199.999": só pontos de milhar, primeiro grupo de 1 a 9. "0.500" e "000.001" não
 * casam aqui e caem no ponto decimal, recusados por terem 3 casas. A tela mostra o valor
 * interpretado (`formatarReais`) para o administrador conferir.
 */
const SO_MILHAR = /^[1-9]\d{0,2}(?:\.\d{3})+$/;
/** "199", "199.9", "199.90" (ponto decimal, como o contrato) ou "199.999" (casas demais). */
const PONTO_DECIMAL = /^(\d+)(?:\.(\d+))?$/;

/**
 * Converte o preço digitado para o formato do contrato ("1234.50"), sem passar por número de
 * ponto flutuante: o valor é preservado sem arredondamento (RN-08).
 */
export function normalizarPreco(entrada: string): ResultadoPreco {
  const texto = entrada.trim().replace(/^R\$\s*/i, "");
  if (!texto) return { ok: false, erro: "Informe o preço." };

  let inteiro: string;
  let decimais: string;
  const virgula = COM_VIRGULA.exec(texto);
  if (virgula) {
    inteiro = (virgula[1] ?? "").replaceAll(".", "");
    decimais = virgula[2] ?? "";
  } else if (SO_MILHAR.test(texto)) {
    inteiro = texto.replaceAll(".", "");
    decimais = "";
  } else {
    const ponto = PONTO_DECIMAL.exec(texto);
    if (!ponto) return { ok: false, erro: ERRO_FORMATO };
    inteiro = ponto[1] ?? "";
    decimais = ponto[2] ?? "";
  }

  if (decimais.length > 2) {
    return { ok: false, erro: "O preço pode ter no máximo duas casas decimais." };
  }
  const centavos = decimais.padEnd(2, "0");
  const semZeros = inteiro.replace(/^0+(?=\d)/, "");
  if (/^0+$/.test(semZeros) && centavos === "00") {
    return { ok: false, erro: "O preço precisa ser maior que zero." };
  }
  const acima =
    semZeros.length > String(PRECO_MAXIMO_INTEIRO).length ||
    Number(semZeros) > PRECO_MAXIMO_INTEIRO ||
    (Number(semZeros) === PRECO_MAXIMO_INTEIRO && centavos !== "00");
  if (acima) return { ok: false, erro: "O preço pode ser no máximo R$ 500.000,00." };
  return { ok: true, valor: `${semZeros}.${centavos}` };
}

/** "1234.50" (formato do contrato) → "R$ 1.234,50", sem passar por ponto flutuante. */
export function formatarReais(valor: string): string {
  const [inteiro = "0", decimais = ""] = valor.split(".");
  const comMilhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${comMilhar},${decimais.padEnd(2, "0").slice(0, 2)}`;
}

/** "199.9" (servidor) → "199,90" (campo da tela). */
export function precoParaTela(preco: string): string {
  const [inteiro = "0", decimais = ""] = preco.split(".");
  return `${inteiro},${decimais.padEnd(2, "0").slice(0, 2)}`;
}

const ERRO_HTTPS = "Use um endereço HTTPS completo (começando com https://).";
const ERRO_CREDENCIAIS = "O endereço não pode ter usuário, senha nem barra invertida (\\).";

/** RN-14: endereço HTTPS completo até 2.048 caracteres. O servidor nunca baixa a URL. */
export function validarUrlImagem(url: string): string | undefined {
  const aparada = url.trim();
  if (!aparada) return "Informe o endereço da imagem.";
  if (comprimento(aparada) > LIMITES.urlMax) {
    return `O endereço pode ter no máximo ${milhar(LIMITES.urlMax)} caracteres.`;
  }
  if (!/^https:\/\//i.test(aparada)) return ERRO_HTTPS;
  // ADR-007: sem barra invertida (navegador e servidor a leem diferente) e sem credenciais.
  if (aparada.includes("\\")) return ERRO_CREDENCIAIS;
  try {
    const endereco = new URL(aparada);
    if (endereco.protocol !== "https:" || !endereco.hostname) return ERRO_HTTPS;
    if (endereco.username || endereco.password) return ERRO_CREDENCIAIS;
  } catch {
    return ERRO_HTTPS;
  }
  return undefined;
}
