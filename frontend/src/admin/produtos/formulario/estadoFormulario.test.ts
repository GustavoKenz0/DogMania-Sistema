import { describe, expect, it } from "vitest";
import type { CategoriaAdmin } from "../../categorias/categoriasApi";
import {
  divergeDoEnviado,
  houveAlteracao,
  montarCorpo,
  prepararEdicao,
  validarFormulario,
  valoresDoProduto,
  valoresIniciais,
} from "./estadoFormulario";
import type { FotoFormulario, ProdutoAdmin, ValoresProduto } from "./estadoFormulario";

/** F09/F10 — preparar, validar e comparar os valores do formulário. */
const CAES = "c0000000-0000-4000-8000-000000000001";
const GATOS = "c0000000-0000-4000-8000-000000000002";
const RACAO = "50000000-0000-4000-8000-000000000001";
const AREIA = "50000000-0000-4000-8000-000000000002";

const CATEGORIAS: CategoriaAdmin[] = [
  {
    id: CAES,
    nome: "Cães",
    ordem: 1,
    quantidade_produtos: 0,
    subcategorias: [{ id: RACAO, nome: "Ração", ligadas_ids: [], quantidade_produtos: 0 }],
  },
  {
    id: GATOS,
    nome: "Gatos",
    ordem: 2,
    quantidade_produtos: 0,
    subcategorias: [{ id: AREIA, nome: "Areias", ligadas_ids: [], quantidade_produtos: 0 }],
  },
];

function produto(extra: Partial<ProdutoAdmin> = {}): ProdutoAdmin {
  return {
    id: "a0000000-0000-4000-8000-000000000001",
    nome: "Ração Premium",
    preco: "199.90",
    categoria: { id: CAES, nome: "Cães" },
    subcategoria: { id: RACAO, nome: "Ração" },
    selo: "Oferta",
    imagem_url: "/imagens/produtos/racao.webp",
    descricao: "Ração para cães adultos.",
    disponibilidade: "sem_estoque",
    subcategoria_legada: null,
    imagem: { tipo: "arquivo", chave: "produtos/racao.webp" },
    imagens_extras: [],
    fotos_extras: [],
    criado_em: "2026-12-01T10:00:00Z",
    atualizado_em: "2026-12-01T10:00:00Z",
    ...extra,
  };
}

const pronta = (id: string, imagem: FotoFormulario["imagem"], url = ""): FotoFormulario => ({
  id,
  nome: "",
  situacao: "pronta",
  imagem,
  url,
});
const porUrl = (url: string) => pronta(url, { tipo: "url", url }, url);
const porArquivo = (chave: string) => pronta(chave, { tipo: "arquivo", chave });
const fotos = (...lista: FotoFormulario[]) => ({ fotos: lista, urlDigitada: "" });

function validos(extra: Partial<ValoresProduto> = {}): ValoresProduto {
  return {
    ...valoresIniciais(),
    nome: "  Ração Premium  ",
    descricao: "  Boa ração.  ",
    preco: "1.234,50",
    categoriaId: CAES,
    subcategoriaId: RACAO,
    selo: "  Oferta  ",
    imagem: fotos(porUrl("https://cdn.exemplo.com/a.jpg")),
    ...extra,
  };
}

describe("valores iniciais do cadastro (RN-15)", () => {
  it("começa vazio, À venda e sem fotos", () => {
    expect(valoresIniciais()).toEqual({
      nome: "",
      descricao: "",
      preco: "",
      categoriaId: "",
      subcategoriaId: "",
      selo: "",
      disponibilidade: "a_venda",
      imagem: { fotos: [], urlDigitada: "" },
    });
  });
});

describe("valores do produto para edição (F10)", () => {
  it("traz os dados atuais, preço no formato da tela e a imagem enviada", () => {
    expect(valoresDoProduto(produto())).toEqual({
      nome: "Ração Premium",
      descricao: "Ração para cães adultos.",
      preco: "199,90",
      categoriaId: CAES,
      subcategoriaId: RACAO,
      selo: "Oferta",
      disponibilidade: "sem_estoque",
      imagem: fotos(
        pronta("atual-0", { tipo: "arquivo", chave: "produtos/racao.webp" }, "/imagens/produtos/racao.webp"),
      ),
    });
  });

  it("imagem por endereço e selo ausente", () => {
    const v = valoresDoProduto(
      produto({
        selo: null,
        subcategoria: null,
        imagem: { tipo: "url", url: "https://cdn.exemplo.com/a.jpg" },
        imagem_url: "https://cdn.exemplo.com/a.jpg",
      }),
    );
    expect(v.selo).toBe("");
    expect(v.subcategoriaId).toBe("");
    const { url, imagem } = v.imagem.fotos[0] ?? {};
    expect([url, imagem?.tipo]).toEqual(["https://cdn.exemplo.com/a.jpg", "url"]);
  });
});

describe("validarFormulario (RF-ADM-08)", () => {
  it("formulário válido não tem erros", () => {
    expect(validarFormulario(validos(), CATEGORIAS)).toEqual({});
  });

  it("aponta cada campo obrigatório", () => {
    expect(validarFormulario(valoresIniciais(), CATEGORIAS)).toEqual({
      nome: "Informe o nome do produto.",
      descricao: "Informe a descrição do produto.",
      preco: "Informe o preço.",
      categoria_id: "Escolha a categoria.",
      imagem: "Escolha pelo menos uma foto do produto.",
    });
  });

  it("categoria inexistente e subcategoria de outra categoria (RN-09, RN-11)", () => {
    expect(validarFormulario(validos({ categoriaId: "x" }), CATEGORIAS).categoria_id).toBe(
      "Escolha a categoria.",
    );
    expect(validarFormulario(validos({ subcategoriaId: AREIA }), CATEGORIAS).subcategoria_id).toBe(
      "Escolha uma subcategoria da categoria selecionada.",
    );
  });

  it("fotos: enviando, falhou, endereço esquecido e endereço inseguro", () => {
    const boa = porArquivo("a.webp");
    const erro = (imagem: ValoresProduto["imagem"]) =>
      validarFormulario(validos({ imagem }), CATEGORIAS).imagem;
    expect(erro(fotos(boa))).toBeUndefined();
    expect(erro(fotos(boa, { ...boa, id: "b", situacao: "enviando", imagem: null }))).toBe(
      "Aguarde o envio das fotos terminar.",
    );
    expect(erro(fotos(boa, { ...boa, id: "b", situacao: "falhou", imagem: null }))).toBe(
      "Uma foto não foi enviada. Tente de novo ou exclua essa foto.",
    );
    expect(erro({ ...fotos(boa), urlDigitada: "https://a.com/b.png" })).toMatch(/Adicionar endereço/);
    expect(erro(fotos(boa, porUrl("javascript:alert(1)")))).toBe(
      "Foto 2: Use um endereço HTTPS completo (começando com https://).",
    );
  });
});

describe("montarCorpo (ProdutoEntrada)", () => {
  it("apara os textos, normaliza o preço e leva a disponibilidade sempre", () => {
    expect(montarCorpo(validos())).toEqual({
      nome: "Ração Premium",
      descricao: "Boa ração.",
      preco: "1234.50",
      categoria_id: CAES,
      subcategoria_id: RACAO,
      selo: "Oferta",
      imagem: { tipo: "url", url: "https://cdn.exemplo.com/a.jpg" },
      imagens_extras: [],
      disponibilidade: "a_venda",
    });
  });

  it("opcionais vazios viram null", () => {
    const corpo = montarCorpo(validos({ subcategoriaId: "", selo: "   " }));
    expect(corpo.subcategoria_id).toBeNull();
    expect(corpo.selo).toBeNull();
  });

  it("a primeira foto é a principal e as outras vão em ordem (ADR-013)", () => {
    const corpo = montarCorpo(
      validos({ imagem: fotos(porArquivo("b.webp"), porUrl("https://a.com/1.png"), porArquivo("c.webp")) }),
    );
    expect(corpo.imagem).toEqual({ tipo: "arquivo", chave: "b.webp" });
    expect(corpo.imagens_extras).toEqual([
      { tipo: "url", url: "https://a.com/1.png" },
      { tipo: "arquivo", chave: "c.webp" },
    ]);
  });

  it("edição sem mudanças devolve o produto como veio (omissão não apaga)", () => {
    const p = produto();
    expect(montarCorpo(valoresDoProduto(p))).toEqual({
      nome: p.nome,
      descricao: p.descricao,
      preco: "199.90",
      categoria_id: CAES,
      subcategoria_id: RACAO,
      selo: "Oferta",
      imagem: { tipo: "arquivo", chave: "produtos/racao.webp" },
      imagens_extras: [],
      disponibilidade: "sem_estoque",
    });
  });

  it("subcategoria legada: sem escolha nova, o corpo leva null (o servidor preserva, RN-11)", () => {
    const p = produto({ subcategoria: null, subcategoria_legada: "Rações Antigas" });
    expect(montarCorpo(valoresDoProduto(p)).subcategoria_id).toBeNull();
  });
});

describe("houveAlteracao (sair sem salvar)", () => {
  it("compara os valores, não a identidade", () => {
    const a = valoresDoProduto(produto());
    expect(houveAlteracao(a, valoresDoProduto(produto()))).toBe(false);
    expect(houveAlteracao(a, { ...a, nome: "Outro" })).toBe(true);
    expect(houveAlteracao(a, { ...a, imagem: { ...a.imagem, urlDigitada: "https://" } })).toBe(true);
  });
});

describe("divergeDoEnviado (B2: a mesma chave devolve o produto antigo)", () => {
  const corpo = () => montarCorpo(valoresDoProduto(produto()));
  it("igual ao enviado, inclusive preço em outra grafia", () => {
    expect(divergeDoEnviado(produto(), corpo())).toBe(false);
    expect(divergeDoEnviado(produto({ preco: "199.9" }), corpo())).toBe(false);
  });
  it.each<[string, Partial<ProdutoAdmin>]>([
    ["nome", { nome: "Outro" }],
    ["descrição", { descricao: "Outra descrição" }],
    ["preço", { preco: "10.00" }],
    ["categoria", { categoria: { id: GATOS, nome: "Gatos" } }],
    ["subcategoria", { subcategoria: null }],
    ["selo", { selo: null }],
    ["imagem", { imagem: { tipo: "url", url: "https://cdn.exemplo.com/a.jpg" } }],
    ["fotos extras", { imagens_extras: [{ tipo: "arquivo", chave: "produtos/b.webp" }] }],
    ["disponibilidade", { disponibilidade: "a_venda" }],
  ])("difere em %s", (_campo, extra) => {
    expect(divergeDoEnviado(produto(extra), corpo())).toBe(true);
  });
});

describe("prepararEdicao (RN-11, ADR-007)", () => {
  it("subcategoria entre as opções: sem legada", () => {
    expect(prepararEdicao(produto(), CATEGORIAS).legada).toBeNull();
  });
  it("legada do servidor", () => {
    const r = prepararEdicao(produto({ subcategoria: null, subcategoria_legada: "Antiga" }), CATEGORIAS);
    expect(r.legada).toBe("Antiga");
  });
  it("subcategoria fora das opções vira legada e sai do valor inicial", () => {
    const r = prepararEdicao(produto({ subcategoria: { id: AREIA, nome: "Areias" } }), CATEGORIAS);
    expect(r.legada).toBe("Areias");
    expect(r.inicial.subcategoriaId).toBe("");
  });
});
