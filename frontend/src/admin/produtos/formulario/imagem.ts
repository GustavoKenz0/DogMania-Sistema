/**
 * Imagem do produto na tela (F13, RN-14). Este filtro é só conveniência: o servidor verifica o
 * conteúdo de novo e regrava em WebP (ADR-001). Nada aqui torna um arquivo confiável.
 */

/** 5 MB (RN-14). O servidor responde 413 acima disso. */
export const TAMANHO_MAXIMO_IMAGEM = 5 * 1024 * 1024;

/** Tipos aceitos, com as extensões e a assinatura (bytes iniciais) de cada um. */
const FORMATOS = [
  {
    tipo: "image/jpeg",
    // Nomes antigos que alguns sistemas ainda declaram para JPEG.
    apelidos: ["image/jpg", "image/pjpeg"],
    extensoes: ["jpg", "jpeg"],
    confere: (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    tipo: "image/png",
    apelidos: [],
    extensoes: ["png"],
    confere: (b: Uint8Array) =>
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, i) => b[i] === byte),
  },
  {
    tipo: "image/webp",
    apelidos: [],
    extensoes: ["webp"],
    // "RIFF" .... "WEBP"
    confere: (b: Uint8Array) =>
      [0x52, 0x49, 0x46, 0x46].every((byte, i) => b[i] === byte) &&
      [0x57, 0x45, 0x42, 0x50].every((byte, i) => b[i + 8] === byte),
  },
] as const;

/** Para o atributo `accept` do campo de arquivo. */
export const TIPOS_ACEITOS = [
  ...FORMATOS.flatMap((f) => [f.tipo, ...f.apelidos]),
  ...FORMATOS.flatMap((f) => f.extensoes.map((e) => `.${e}`)),
].join(",");

const ERRO_TIPO = "Use uma imagem JPG, PNG ou WebP.";
const ERRO_CONTEUDO = "O conteúdo do arquivo não é uma imagem JPG, PNG ou WebP válida.";
export const ERRO_TAMANHO = "O arquivo passa de 5 MB. Escolha uma imagem menor.";

function extensao(nome: string): string {
  const ponto = nome.lastIndexOf(".");
  return ponto < 0 ? "" : nome.slice(ponto + 1).toLowerCase();
}

function lerInicio(arquivo: File, bytes: number): Promise<Uint8Array> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(new Uint8Array(leitor.result as ArrayBuffer));
    leitor.onerror = () => rejeitar(leitor.error ?? new Error("leitura falhou"));
    leitor.readAsArrayBuffer(arquivo.slice(0, bytes));
  });
}

/**
 * Devolve a mensagem de erro, ou `undefined` se o arquivo pode ser enviado. A extensão e o tipo
 * declarado (vazio é comum em alguns aparelhos) só precisam ser de um formato aceito; quem decide
 * é a assinatura do conteúdo. Os três não precisam combinar: muitos sites entregam WebP com nome
 * .jpg ou .png, e o servidor também olha só o conteúdo (ADR-008).
 */
export async function verificarArquivoImagem(arquivo: File): Promise<string | undefined> {
  const aceitos = TIPOS_ACEITOS.split(",");
  if (!aceitos.includes(`.${extensao(arquivo.name)}`)) return ERRO_TIPO;
  if (arquivo.type !== "" && !aceitos.includes(arquivo.type)) return ERRO_TIPO;
  if (arquivo.size === 0) return "O arquivo está vazio.";
  if (arquivo.size > TAMANHO_MAXIMO_IMAGEM) return ERRO_TAMANHO;
  try {
    const inicio = await lerInicio(arquivo, 12);
    return FORMATOS.some((f) => f.confere(inicio)) ? undefined : ERRO_CONTEUDO;
  } catch {
    return "Não foi possível ler o arquivo. Escolha-o de novo.";
  }
}

/**
 * Prévia local como `data:` do arquivo já validado. A CSP do Caddy permite `img-src data:` e
 * não permite `blob:`, por isso não se usa `URL.createObjectURL` aqui.
 */
export function lerComoDataUrl(arquivo: File): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(String(leitor.result));
    leitor.onerror = () => rejeitar(leitor.error ?? new Error("leitura falhou"));
    leitor.readAsDataURL(arquivo);
  });
}

/**
 * Só `https:` absoluto ou caminho da própria loja ("/imagens/...") vira `src` de prévia.
 * Qualquer outra coisa (http:, data:, javascript:, "//outro-site") é recusada.
 */
export function urlSeguraParaPrevia(url: string): string | null {
  const texto = url.trim();
  // O navegador descarta tab e quebra de linha ao ler o endereço: "/<tab>/site" viraria "//site".
  if (/[\t\n\r]/.test(texto)) return null;
  if (/^\/(?![/\\])/.test(texto)) return texto;
  if (!/^https:\/\//i.test(texto) || texto.includes("\\")) return null;
  try {
    const endereco = new URL(texto);
    const seguro = endereco.protocol === "https:" && endereco.hostname && !endereco.username && !endereco.password;
    return seguro ? texto : null;
  } catch {
    return null;
  }
}

/** A Vercel recusa pedidos acima de 4,5 MB (ADR-012): acima de 4 MB, a foto vai reduzida. */
export const TAMANHO_SEM_REDUCAO = 4 * 1024 * 1024;
/** Mesmo lado máximo que o servidor guarda (ADR-008): reduzir aqui não perde nada. */
const LADO_MAXIMO = 1600;

/**
 * Devolve a foto pronta para envio. Se o navegador não conseguir reduzir, devolve o original e o
 * servidor decide. JPEG com fundo branco, porque nem todo navegador grava WebP.
 */
export async function reduzirParaEnvio(arquivo: File): Promise<File> {
  if (arquivo.size <= TAMANHO_SEM_REDUCAO) return arquivo;
  try {
    const foto = await createImageBitmap(arquivo);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(foto.width, foto.height));
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(foto.width * escala));
    tela.height = Math.max(1, Math.round(foto.height * escala));
    const pincel = tela.getContext("2d");
    if (!pincel) return arquivo;
    pincel.fillStyle = "#fff";
    pincel.fillRect(0, 0, tela.width, tela.height);
    pincel.imageSmoothingQuality = "high";
    pincel.drawImage(foto, 0, 0, tela.width, tela.height);
    foto.close();
    const reduzida = await new Promise<Blob | null>((resolver) => tela.toBlob(resolver, "image/jpeg", 0.92));
    if (!reduzida || reduzida.size >= arquivo.size) return arquivo;
    return new File([reduzida], arquivo.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return arquivo;
  }
}

export function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
  return `${mb.toLocaleString("pt-BR")} MB`;
}
