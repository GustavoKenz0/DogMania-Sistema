import { describe, expect, it } from "vitest";
import { linkMapa, linkWhatsapp } from "./linksDaLoja";
import type { DadosLojaLinks } from "./linksDaLoja";

const LOJA: DadosLojaLinks = {
  whatsapp: "5544999990000",
  link_whatsapp: "https://wa.me/5544999990000?text=Ol%C3%A1",
  endereco: "Av. Brasil, 100",
  cidade: "Maringá",
  uf: "PR",
  cep: "87000-000",
};

describe("links externos da loja (appsec, F01/F02)", () => {
  it("usa o link do WhatsApp recebido quando é https de wa.me ou api.whatsapp.com", () => {
    expect(linkWhatsapp(LOJA)).toBe(LOJA.link_whatsapp);
    const api = { ...LOJA, link_whatsapp: "https://api.whatsapp.com/send?phone=5544999990000" };
    expect(linkWhatsapp(api)).toBe(api.link_whatsapp);
  });

  it.each(["javascript:alert(1)", "http://wa.me/5544", "https://wa.me.mal.com/x", "https://evil.com/wa.me/"])(
    "link adulterado %s é trocado pelo montado com os dígitos",
    (link) => {
      expect(linkWhatsapp({ ...LOJA, link_whatsapp: link })).toBe("https://wa.me/5544999990000");
    },
  );

  it("sem dígitos válidos não há link", () => {
    expect(linkWhatsapp({ ...LOJA, link_whatsapp: "x", whatsapp: "abc" })).toBeNull();
  });

  it("mapa é uma busca do Google Maps pelo endereço completo, codificado", () => {
    const url = new URL(linkMapa(LOJA));
    expect(url.origin).toBe("https://www.google.com");
    expect(url.pathname).toBe("/maps/search/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("query")).toBe("Av. Brasil, 100, Maringá - PR, 87000-000");
  });
});
