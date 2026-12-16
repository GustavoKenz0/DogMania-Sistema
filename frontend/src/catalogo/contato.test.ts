import { describe, expect, it } from "vitest";
import { formatarPreco, formatarWhatsapp, linkTelefone } from "./formatos";
import { enderecoCatalogo, lerOrdem, lerPagina } from "./parametros";
import { linkConversa, mensagemDoCartao, mensagemDoProduto } from "./whatsapp";

const LOJA = {
  whatsapp: "554499865542",
  link_whatsapp: "https://wa.me/554499865542",
  endereco: "Av. Humaitá, 299 — Maringá/PR",
  cidade: "Maringá",
  uf: "PR",
  cep: "87014-200",
};

const PRODUTO = {
  nome: "Ração Golden",
  preco: "199.90",
  categoria: { id: "c", nome: "Cães" },
};

describe("preço (RN-08: sem arredondar)", () => {
  it.each([
    ["199.90", "R$ 199,90"],
    ["10", "R$ 10,00"],
    ["0.5", "R$ 0,50"],
    ["1299.9", "R$ 1.299,90"],
    ["500000.00", "R$ 500.000,00"],
    ["1234567.89", "R$ 1.234.567,89"],
  ])("%s vira %s", (entrada, esperado) => {
    expect(formatarPreco(entrada)).toBe(esperado);
  });
});

describe("contatos do rodapé (RN-35)", () => {
  it("WhatsApp legível a partir dos dígitos oficiais", () => {
    expect(formatarWhatsapp("554499865542")).toBe("+55 44 9986-5542");
    expect(formatarWhatsapp("5544999865542")).toBe("+55 44 99986-5542");
  });

  it("telefone vira link tel: com o código do país", () => {
    expect(linkTelefone("(44) 3225-0871")).toBe("tel:+554432250871");
    expect(linkTelefone("+55 (44) 3031-7871")).toBe("tel:+554430317871");
    expect(linkTelefone("abc")).toBeNull();
  });
});

describe("mensagem do WhatsApp (RN-31, RN-32)", () => {
  it("cartão: nome, preço e pergunta de disponibilidade", () => {
    expect(mensagemDoCartao(PRODUTO)).toBe(
      "Olá! Tenho interesse no produto Ração Golden (R$ 199,90). Ele está disponível?",
    );
  });

  it("página: também categoria, entrega ou retirada e pagamento", () => {
    const mensagem = mensagemDoProduto(PRODUTO);
    expect(mensagem).toContain("Ração Golden");
    expect(mensagem).toContain("Cães");
    expect(mensagem).toContain("R$ 199,90");
    expect(mensagem).toMatch(/disponível\?/);
    expect(mensagem).toMatch(/entrega ou retirar na loja\?/);
    expect(mensagem).toMatch(/formas de pagamento\?/);
  });

  it("nunca afirma venda, pedido ou reserva (RN-33, RN-34)", () => {
    for (const mensagem of [mensagemDoCartao(PRODUTO), mensagemDoProduto(PRODUTO)]) {
      expect(mensagem).not.toMatch(/comprei|pedido|reserv|venda (confirmada|concluída)|paguei/i);
    }
  });

  it("monta o link com o número oficial e codifica acentos e símbolos", () => {
    const especial = { ...PRODUTO, nome: "Ração & Petisco 100% #1" };
    const link = linkConversa(LOJA, mensagemDoCartao(especial));
    expect(link).not.toBeNull();
    const url = new URL(link ?? "");
    expect(url.origin + url.pathname).toBe("https://wa.me/554499865542");
    expect(url.searchParams.get("text")).toBe(mensagemDoCartao(especial));
    expect(link).not.toContain(" ");
  });

  it("sem dados válidos da loja não há link", () => {
    expect(linkConversa(null, "oi")).toBeNull();
    expect(linkConversa({ ...LOJA, link_whatsapp: "javascript:x", whatsapp: "x" }, "oi")).toBeNull();
  });
});

describe("página no endereço (RN-48)", () => {
  const ler = (texto: string) => lerPagina(new URLSearchParams(texto));

  it.each([
    ["", 1],
    ["pagina=3", 3],
    ["pagina=0", 1],
    ["pagina=-2", 1],
    ["pagina=abc", 1],
    ["pagina=2.5", 1],
    ["pagina=1e3", 1],
    ["pagina=99999999", 1],
  ])("%s → %i", (texto, esperado) => {
    expect(ler(texto)).toBe(esperado);
  });

  it("endereço preserva filtros e só mostra a página quando passa da primeira", () => {
    const filtros = { busca: "ração", categoria: "c1", subcategoria: "s1" };
    expect(enderecoCatalogo(filtros, 1)).toBe(
      "/catalogo?busca=ra%C3%A7%C3%A3o&categoria=c1&subcategoria=s1",
    );
    expect(enderecoCatalogo(filtros, 2)).toBe(
      "/catalogo?busca=ra%C3%A7%C3%A3o&categoria=c1&subcategoria=s1&pagina=2",
    );
    expect(enderecoCatalogo({}, 3)).toBe("/catalogo?pagina=3");
  });
});

describe("ordem no endereço (RN-48, ADR-004)", () => {
  const ler = (texto: string) => lerOrdem(new URLSearchParams(texto));

  it.each([
    ["", "recentes"],
    ["ordem=recentes", "recentes"],
    ["ordem=menor_preco", "menor_preco"],
    ["ordem=maior_preco", "maior_preco"],
    ["ordem=nome", "nome"],
    ["ordem=xyz", "recentes"],
    ["ordem=NOME", "recentes"],
  ])("%s → %s", (texto, esperado) => {
    expect(ler(texto)).toBe(esperado);
  });

  it("endereço leva a ordem antes da página e omite o padrão", () => {
    expect(enderecoCatalogo({ busca: "x" }, 2, "menor_preco")).toBe("/catalogo?busca=x&ordem=menor_preco&pagina=2");
    expect(enderecoCatalogo({}, 1, "nome")).toBe("/catalogo?ordem=nome");
    expect(enderecoCatalogo({ busca: "x" }, 1, "recentes")).toBe("/catalogo?busca=x");
  });
});
