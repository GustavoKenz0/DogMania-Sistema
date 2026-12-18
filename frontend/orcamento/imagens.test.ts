// @vitest-environment node
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Orçamento das imagens fixas do site (RNF-05, medição de 18/12/2026 em
 * docs/backlog/desempenho-2026-12-18.md). No celular, a home só ficou abaixo de 3 s depois que o
 * banner passou de 471 KB (JPG) para 119 KB (WebP 1280 px) e a logo de 85 KB (PNG) para 26 KB (WebP).
 * Trocar uma foto por outra mais pesada sem gerar as larguras volta a reprovar o requisito.
 */
/** Mesmas larguras de LARGURAS_BANNER (src/home/banners.tsx), que o teste do carrossel confere no srcset. */
const LARGURAS_BANNER = [640, 960, 1280, 1600, 2000];
const PUBLICO = join(process.cwd(), "public");
const kb = (caminho: string) => statSync(join(PUBLICO, caminho)).size / 1024;

describe("orçamento das imagens fixas (RNF-05)", () => {
  it("cada banner existe em todas as larguras, só em WebP", () => {
    const arquivos = readdirSync(join(PUBLICO, "banners")).filter((f) => f !== "CREDITOS.md");
    expect(arquivos.every((f) => f.endsWith(".webp"))).toBe(true);
    for (const n of [1, 2, 3]) {
      for (const w of LARGURAS_BANNER) expect(arquivos).toContain(`banner-${n}-${w}.webp`);
    }
  });

  it("a largura usada no celular (1280 px) fica até 130 KB e a maior até 270 KB", () => {
    for (const n of [1, 2, 3]) {
      expect(kb(`banners/banner-${n}-1280.webp`)).toBeLessThanOrEqual(130);
      expect(kb(`banners/banner-${n}-2000.webp`)).toBeLessThanOrEqual(270);
    }
  });

  it("a logo do cabeçalho fica até 30 KB", () => {
    expect(kb("marca/logo-dogmania.webp")).toBeLessThanOrEqual(30);
  });
});
