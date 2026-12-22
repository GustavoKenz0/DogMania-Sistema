import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TAMANHO_MAXIMO_IMAGEM,
  TAMANHO_SEM_REDUCAO,
  formatarTamanho,
  lerComoDataUrl,
  reduzirParaEnvio,
  urlSeguraParaPrevia,
  verificarArquivoImagem,
} from "./imagem";

/** F13 — filtro da tela antes do envio. O servidor revalida pelo conteúdo (ADR-001). */
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0];
const HTML = [...new TextEncoder().encode("<html><script>")];

function arquivo(nome: string, tipo: string, inicio: number[], tamanho = inicio.length): File {
  const bytes = new Uint8Array(tamanho);
  bytes.set(inicio.slice(0, tamanho));
  return new File([bytes], nome, { type: tipo });
}

describe("verificarArquivoImagem (RN-14)", () => {
  it("o limite é 5 MB (5 × 1024 × 1024 bytes)", () => {
    expect(TAMANHO_MAXIMO_IMAGEM).toBe(5 * 1024 * 1024);
  });

  it.each([
    ["racao.png", "image/png", PNG],
    ["racao.jpg", "image/jpeg", JPEG],
    ["racao.JPEG", "image/jpeg", JPEG],
    ["racao.webp", "image/webp", WEBP],
    ["sem-tipo.png", "", PNG],
    ["sem-tipo.jpg", "", JPEG],
    ["foto.jpg", "image/jpg", JPEG],
    ["foto.jpg", "image/pjpeg", JPEG],
  ])("aceita %s", async (nome, tipo, inicio) => {
    expect(await verificarArquivoImagem(arquivo(nome, tipo, inicio))).toBeUndefined();
  });

  // Muitos sites entregam WebP com nome .jpg ou .png: o que vale é o conteúdo, como no servidor.
  it.each([
    ["webp-como-jpg.jpg", "image/jpeg", WEBP],
    ["webp-como-jpeg.jpeg", "image/jpeg", WEBP],
    ["webp-como-png.png", "image/png", WEBP],
    ["png-como-jpg.jpg", "image/jpeg", PNG],
    ["jpg-como-webp.webp", "image/webp", JPEG],
    ["tipo-png-ext-jpg.jpg", "image/png", PNG],
  ])("aceita imagem de outro formato aceito, apesar do nome: %s", async (nome, tipo, inicio) => {
    expect(await verificarArquivoImagem(arquivo(nome, tipo, inicio))).toBeUndefined();
  });

  it("aceita exatamente 5 MB", async () => {
    const f = arquivo("grande.png", "image/png", PNG, TAMANHO_MAXIMO_IMAGEM);
    expect(await verificarArquivoImagem(f)).toBeUndefined();
  });

  it("recusa 5 MB + 1 byte", async () => {
    const f = arquivo("grande.png", "image/png", PNG, TAMANHO_MAXIMO_IMAGEM + 1);
    expect(await verificarArquivoImagem(f)).toBe("O arquivo passa de 5 MB. Escolha uma imagem menor.");
  });

  it("recusa arquivo vazio", async () => {
    const f = new File([], "vazio.png", { type: "image/png" });
    expect(await verificarArquivoImagem(f)).toBe("O arquivo está vazio.");
  });

  it.each([
    ["anima.gif", "image/gif", GIF],
    ["vetor.svg", "image/svg+xml", [...new TextEncoder().encode("<svg onload=")]],
    ["doc.pdf", "application/pdf", [0x25, 0x50, 0x44, 0x46]],
    ["trocado.gif", "image/png", PNG],
    ["sem-tipo.gif", "", GIF],
    ["extensao-certa.png", "image/gif", PNG],
  ])("recusa tipo ou extensão fora da lista: %s", async (nome, tipo, inicio) => {
    expect(await verificarArquivoImagem(arquivo(nome, tipo, inicio))).toBe(
      "Use uma imagem JPG, PNG ou WebP.",
    );
  });

  it.each([
    ["pagina.png", "image/png", HTML],
    ["sem-tipo-html.png", "", HTML],
    ["gif.png", "image/png", GIF],
    ["riff-nao-webp.webp", "image/webp", [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x41, 0x56, 0x49, 0x20]],
  ])("recusa conteúdo que não é JPG, PNG nem WebP: %s", async (nome, tipo, inicio) => {
    expect(await verificarArquivoImagem(arquivo(nome, tipo, inicio))).toBe(
      "O conteúdo do arquivo não é uma imagem JPG, PNG ou WebP válida.",
    );
  });
});

describe("urlSeguraParaPrevia (só https: ou caminho da própria loja vira src)", () => {
  it.each([
    ["https://cdn.exemplo.com/a.jpg", "https://cdn.exemplo.com/a.jpg"],
    ["/imagens/produtos/abc.webp", "/imagens/produtos/abc.webp"],
  ])("aceita %s", (url, esperado) => {
    expect(urlSeguraParaPrevia(url)).toBe(esperado);
  });

  it.each([
    "http://cdn.exemplo.com/a.jpg",
    "javascript:alert(1)",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "//evil.example/a.jpg",
    "/\\evil.example/a.jpg",
    // O navegador descarta tab e quebra de linha ao ler o endereço: viraria "//evil.example".
    "/\t/evil.example/a.jpg",
    "/\n/evil.example/a.jpg",
    "/\r\\evil.example/a.jpg",
    "imagens/a.webp",
    "",
    "https://",
    "https://usuario:senha@cdn.exemplo.com/a.jpg",
    "https://cdn.exemplo.com\\a.jpg",
  ])("recusa %j", (url) => {
    expect(urlSeguraParaPrevia(url)).toBeNull();
  });
});

describe("prévia local", () => {
  it("lê o arquivo como data: do tipo validado (CSP img-src permite data:, não blob:)", async () => {
    const url = await lerComoDataUrl(arquivo("racao.png", "image/png", PNG));
    expect(url.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("formata o tamanho para a tela", () => {
    expect(formatarTamanho(512)).toBe("512 bytes");
    expect(formatarTamanho(300 * 1024)).toBe("300 KB");
    expect(formatarTamanho(Math.round(1.5 * 1024 * 1024))).toBe("1,5 MB");
  });
});

describe("reduzirParaEnvio (limite de 4,5 MB por pedido na Vercel, ADR-012)", () => {
  const grande = () => arquivo("racao.foto.png", "image/png", PNG, TAMANHO_SEM_REDUCAO + 1);

  function navegador(largura: number, altura: number, saida: Blob | null) {
    const telas: HTMLCanvasElement[] = [];
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: largura, height: altura, close: vi.fn() }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      telas.push(this);
      return { fillRect: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((aoTerminar) => aoTerminar(saida));
    return telas;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("não mexe na foto até 4 MB", async () => {
    const pequena = arquivo("a.png", "image/png", PNG, TAMANHO_SEM_REDUCAO);
    expect(await reduzirParaEnvio(pequena)).toBe(pequena);
  });

  it("reduz a maior para 1600 px e troca a extensão", async () => {
    const telas = navegador(4000, 3000, new Blob([new Uint8Array(JPEG)]));
    const enviada = await reduzirParaEnvio(grande());
    expect([telas[0]?.width, telas[0]?.height]).toEqual([1600, 1200]);
    expect([enviada.name, enviada.type, enviada.size]).toEqual(["racao.foto.jpg", "image/jpeg", JPEG.length]);
  });

  it("envia o original se o navegador não conseguir reduzir", async () => {
    navegador(4000, 3000, null);
    const original = grande();
    expect(await reduzirParaEnvio(original)).toBe(original);
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("sem memória")));
    expect(await reduzirParaEnvio(original)).toBe(original);
  });
});
