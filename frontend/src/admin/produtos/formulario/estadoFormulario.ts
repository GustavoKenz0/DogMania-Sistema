/** Valores do formulário de produto (F09, F10, F13): preparar, validar, comparar e enviar. */
import type { components } from "../../../api/esquema";
import type { CategoriaAdmin } from "../../categorias/categoriasApi";
import {
  normalizarPreco,
  precoParaTela,
  validarDescricao,
  validarNome,
  validarSelo,
  validarUrlImagem,
} from "./validacao";

export type ProdutoAdmin = components["schemas"]["ProdutoAdmin"];
export type ProdutoEntrada = components["schemas"]["ProdutoEntrada"];
export type Disponibilidade = components["schemas"]["Disponibilidade"];
export type ImagemEnviada = components["schemas"]["ImagemEnviada"];

/** RN-14: a principal e até cinco extras (ADR-013). Igual a FOTOS_MAX do servidor. */
export const FOTOS_MAX = 6;

type ImagemEntrada = ProdutoEntrada["imagem"];

/** Uma foto do formulário. Só a `pronta` tem `imagem`, o valor que vai para o produto. */
export interface FotoFormulario {
  id: string;
  /** Nome do arquivo escolhido; vazio nas fotos que já vieram do produto ou por endereço. */
  nome: string;
  situacao: "enviando" | "pronta" | "falhou";
  imagem: ImagemEntrada | null;
  /** Endereço para exibir. */
  url: string;
  erro?: string;
}

export interface FotosFormulario {
  /** Em ordem: a primeira é a principal. */
  fotos: FotoFormulario[];
  /** Endereço digitado e ainda não adicionado. */
  urlDigitada: string;
  /** Arquivos recém-escolhidos ainda em conferência: ainda não estão em `fotos`. */
  conferindo?: boolean;
}

export interface ValoresProduto {
  nome: string;
  descricao: string;
  preco: string;
  categoriaId: string;
  /** "" = sem subcategoria nova (na edição, mantém a legada, se houver). */
  subcategoriaId: string;
  selo: string;
  disponibilidade: Disponibilidade;
  imagem: FotosFormulario;
}

/** Nomes dos campos como o servidor os devolve em `Erro.campos` (primeiro trecho). */
export type CampoProduto =
  | "nome"
  | "descricao"
  | "preco"
  | "categoria_id"
  | "subcategoria_id"
  | "selo"
  | "imagem"
  | "disponibilidade";

export const CAMPOS_PRODUTO: readonly CampoProduto[] = [
  "nome",
  "descricao",
  "preco",
  "categoria_id",
  "subcategoria_id",
  "selo",
  "disponibilidade",
  "imagem",
];

export type ErrosCampos = Partial<Record<CampoProduto, string>>;

export function valoresIniciais(): ValoresProduto {
  return {
    nome: "",
    descricao: "",
    preco: "",
    categoriaId: "",
    subcategoriaId: "",
    selo: "",
    disponibilidade: "a_venda", // RN-15
    imagem: { fotos: [], urlDigitada: "" },
  };
}

function fotoDoProduto(imagem: ImagemEntrada, url: string, posicao: number): FotoFormulario {
  return {
    id: `atual-${posicao}`,
    nome: "",
    situacao: "pronta",
    imagem,
    // O servidor esvazia o endereço da foto inválida; o painel mostra o que está guardado.
    url: imagem.tipo === "url" ? imagem.url : url,
  };
}

export function valoresDoProduto(produto: ProdutoAdmin): ValoresProduto {
  const extras = produto.imagens_extras.map((imagem, i) =>
    fotoDoProduto(imagem, produto.fotos_extras[i] ?? "", i + 1),
  );
  return {
    nome: produto.nome,
    descricao: produto.descricao,
    preco: precoParaTela(produto.preco),
    categoriaId: produto.categoria.id,
    subcategoriaId: produto.subcategoria?.id ?? "",
    selo: produto.selo ?? "",
    disponibilidade: produto.disponibilidade,
    imagem: {
      fotos: [fotoDoProduto(produto.imagem, produto.imagem_url, 0), ...extras],
      urlDigitada: "",
    },
  };
}

const AGUARDE_FOTOS = "Aguarde o envio das fotos terminar.";

function validarImagem({ fotos, urlDigitada, conferindo }: FotosFormulario): string | undefined {
  if (conferindo) return AGUARDE_FOTOS;
  if (urlDigitada.trim()) return "Clique em “Adicionar endereço” ou apague o endereço digitado.";
  if (fotos.length === 0) return "Escolha pelo menos uma foto do produto.";
  if (fotos.some((f) => f.situacao === "falhou")) {
    return "Uma foto não foi enviada. Tente de novo ou exclua essa foto.";
  }
  if (fotos.some((f) => !f.imagem)) return AGUARDE_FOTOS;
  for (const [i, { imagem }] of fotos.entries()) {
    const problema = imagem?.tipo === "url" ? validarUrlImagem(imagem.url) : undefined;
    if (problema) return `Foto ${i + 1}: ${problema}`;
  }
  return undefined;
}

export function validarFormulario(valores: ValoresProduto, categorias: CategoriaAdmin[]): ErrosCampos {
  const erros: ErrosCampos = {};
  const preco = normalizarPreco(valores.preco);
  const categoria = categorias.find((c) => c.id === valores.categoriaId);
  const candidatos: [CampoProduto, string | undefined][] = [
    ["nome", validarNome(valores.nome)],
    ["descricao", validarDescricao(valores.descricao)],
    ["preco", preco.ok ? undefined : preco.erro],
    ["categoria_id", categoria ? undefined : "Escolha a categoria."],
    [
      "subcategoria_id",
      categoria && valores.subcategoriaId && !categoria.subcategorias.some((s) => s.id === valores.subcategoriaId)
        ? "Escolha uma subcategoria da categoria selecionada."
        : undefined,
    ],
    ["selo", validarSelo(valores.selo)],
    ["imagem", validarImagem(valores.imagem)],
  ];
  for (const [campo, mensagem] of candidatos) {
    if (mensagem) erros[campo] = mensagem;
  }
  return erros;
}

/**
 * Corpo de `ProdutoEntrada`, sempre completo: o contrato dá `a_venda` como padrão de
 * `disponibilidade`, então omitir reativaria um produto Sem estoque. Só chame com valores válidos.
 */
export function montarCorpo(valores: ValoresProduto): ProdutoEntrada {
  const preco = normalizarPreco(valores.preco);
  if (!preco.ok) throw new Error("montarCorpo chamado com preço inválido");
  const [principal, ...extras] = valores.imagem.fotos.flatMap((f) => (f.imagem ? [f.imagem] : []));
  if (!principal) throw new Error("montarCorpo chamado sem foto");
  const selo = valores.selo.trim();
  return {
    nome: valores.nome.trim(),
    descricao: valores.descricao.trim(),
    preco: preco.valor,
    categoria_id: valores.categoriaId,
    subcategoria_id: valores.subcategoriaId || null,
    selo: selo || null,
    imagem: principal,
    imagens_extras: extras,
    disponibilidade: valores.disponibilidade,
  };
}

export function houveAlteracao(inicial: ValoresProduto, atual: ValoresProduto): boolean {
  return JSON.stringify(inicial) !== JSON.stringify(atual);
}

/**
 * Valores da edição e a subcategoria antiga a mostrar (RN-11, ADR-007). Uma subcategoria atual
 * que não está entre as opções da categoria carregada também é tratada como antiga.
 */
export function prepararEdicao(
  produto: ProdutoAdmin,
  categorias: CategoriaAdmin[],
): { inicial: ValoresProduto; legada: string | null } {
  const inicial = valoresDoProduto(produto);
  const { subcategoria } = produto;
  if (!subcategoria) return { inicial, legada: produto.subcategoria_legada };
  const opcoes = categorias.find((c) => c.id === produto.categoria.id)?.subcategorias ?? [];
  if (opcoes.some((s) => s.id === subcategoria.id)) return { inicial, legada: null };
  return { inicial: { ...inicial, subcategoriaId: "" }, legada: subcategoria.nome };
}

function mesmoPreco(a: string, b: string): boolean {
  const x = normalizarPreco(a);
  const y = normalizarPreco(b);
  return x.ok && y.ok ? x.valor === y.valor : a === b;
}

function mesmaImagem(a: ImagemEntrada, b: ImagemEntrada | undefined): boolean {
  if (!b) return false;
  if (a.tipo === "url" && b.tipo === "url") return a.url === b.url;
  if (a.tipo === "arquivo" && b.tipo === "arquivo") return a.chave === b.chave;
  return false;
}

/**
 * O produto devolvido difere do que foi enviado? Acontece quando a mesma `Idempotency-Key`
 * devolve o produto de uma tentativa anterior, feita com outros dados (RNF-21).
 */
export function divergeDoEnviado(gravado: ProdutoAdmin, corpo: ProdutoEntrada): boolean {
  return !(
    gravado.nome === corpo.nome &&
    gravado.descricao.trim() === corpo.descricao.trim() &&
    mesmoPreco(gravado.preco, corpo.preco) &&
    gravado.categoria.id === corpo.categoria_id &&
    (gravado.subcategoria?.id ?? null) === (corpo.subcategoria_id ?? null) &&
    (gravado.selo ?? null) === (corpo.selo ?? null) &&
    mesmaImagem(gravado.imagem, corpo.imagem) &&
    gravado.imagens_extras.length === (corpo.imagens_extras ?? []).length &&
    gravado.imagens_extras.every((extra, i) => mesmaImagem(extra, corpo.imagens_extras?.[i])) &&
    gravado.disponibilidade === (corpo.disponibilidade ?? "a_venda")
  );
}
