/** Apoio dos testes do formulário de produto (F09, F10, F13). Só usado pelos *.test.ts(x). */
import { vi } from "vitest";
import type { CategoriaAdmin } from "../../categorias/categoriasApi";
import type { ProdutoAdmin, ProdutoEntrada } from "./estadoFormulario";

export const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-123",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

export const CAES = "c0000000-0000-4000-8000-000000000001";
export const GATOS = "c0000000-0000-4000-8000-000000000002";
export const RACAO_CAES = "50000000-0000-4000-8000-000000000001";
export const PETISCOS_CAES = "50000000-0000-4000-8000-000000000002";
export const AREIA_GATOS = "50000000-0000-4000-8000-000000000003";
export const PRODUTO_ID = "a0000000-0000-4000-8000-000000000001";

export function categorias(): CategoriaAdmin[] {
  return [
    {
      id: GATOS,
      nome: "Gatos",
      ordem: 2,
      quantidade_produtos: 0,
      subcategorias: [
        { id: AREIA_GATOS, nome: "Areias e Banheiros", ligadas_ids: [], quantidade_produtos: 0 },
      ],
    },
    {
      id: CAES,
      nome: "Cães",
      ordem: 1,
      quantidade_produtos: 1,
      subcategorias: [
        { id: RACAO_CAES, nome: "Ração", ligadas_ids: [], quantidade_produtos: 1 },
        { id: PETISCOS_CAES, nome: "Petiscos e Ossos", ligadas_ids: [], quantidade_produtos: 0 },
      ],
    },
  ];
}

export function produto(extra: Partial<ProdutoAdmin> = {}): ProdutoAdmin {
  return {
    id: PRODUTO_ID,
    nome: "Ração Premium",
    preco: "199.90",
    categoria: { id: CAES, nome: "Cães" },
    subcategoria: { id: RACAO_CAES, nome: "Ração" },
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

export function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const erro = (status: number, codigo: string, mensagem: string, campos: unknown[] = []) =>
  json(status, { codigo, mensagem, campos });

export type Tratador = (corpo: unknown, cabecalhos: Headers) => Response | Promise<Response>;

export interface Chamada {
  chave: string;
  corpo: unknown;
  cabecalhos: Headers;
}

/** fetch simulado por "MÉTODO /caminho"; uma lista responde em ordem e repete a última. */
export function simularApi(rotas: Record<string, Tratador | Tratador[]>): Chamada[] {
  const chamadas: Chamada[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = new URL(String(entrada), "http://localhost");
    const chave = `${init?.method ?? "GET"} ${url.pathname}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    const cabecalhos = new Headers(init?.headers);
    chamadas.push({ chave, corpo, cabecalhos });
    const tratador = chave === "GET /api/admin/sessao" ? () => json(200, SESSAO) : rotas[chave];
    if (!tratador) throw new Error(`rota não simulada: ${chave}`);
    const proximo = Array.isArray(tratador)
      ? tratador.length > 1
        ? tratador.shift()
        : tratador[0]
      : tratador;
    if (!proximo) throw new Error(`fila vazia: ${chave}`);
    return proximo(corpo, cabecalhos);
  });
  return chamadas;
}

/** A chamada com esta chave ("MÉTODO /caminho"); falha o teste se não houve. */
export function chamada(chamadas: Chamada[], chave: string): Chamada {
  const achada = chamadas.find((c) => c.chave === chave);
  if (!achada) throw new Error(`chamada ausente: ${chave}`);
  return achada;
}

/** XMLHttpRequest falso: o envio de arquivo usa XHR para ter progresso (fetch não tem). */
export class XhrFalso {
  static todos: XhrFalso[] = [];
  static get ultimo(): XhrFalso {
    const ultimo = XhrFalso.todos[XhrFalso.todos.length - 1];
    if (!ultimo) throw new Error("nenhum XMLHttpRequest criado");
    return ultimo;
  }
  metodo = "";
  url = "";
  cabecalhos: Record<string, string> = {};
  corpo: unknown = null;
  status = 0;
  responseText = "";
  withCredentials = false;
  abortado = false;
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  timeout = 0;
  constructor() {
    XhrFalso.todos.push(this);
  }
  open(metodo: string, url: string) {
    this.metodo = metodo;
    this.url = url;
  }
  setRequestHeader(nome: string, valor: string) {
    this.cabecalhos[nome] = valor;
  }
  send(corpo: unknown) {
    this.corpo = corpo;
  }
  abort() {
    this.abortado = true;
    this.onabort?.();
  }
  progresso(carregado: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded: carregado, total } as ProgressEvent);
  }
  responder(status: number, corpo?: unknown) {
    this.status = status;
    this.responseText = corpo === undefined ? "" : JSON.stringify(corpo);
    this.onload?.();
  }
  expirar() {
    this.ontimeout?.();
  }
  falharRede() {
    this.onerror?.();
  }
}

export function instalarXhrFalso() {
  XhrFalso.todos = [];
  vi.stubGlobal("XMLHttpRequest", XhrFalso);
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0];

export function arquivoPng(nome = "racao.png", tamanho = 2048): File {
  const bytes = new Uint8Array(tamanho);
  bytes.set(PNG);
  return new File([bytes], nome, { type: "image/png" });
}

export function arquivoGif(nome = "anima.gif"): File {
  return new File([new Uint8Array(GIF)], nome, { type: "image/gif" });
}

/** O servidor simulado devolve o que recebeu (como um POST bem-sucedido faria). */
export function produtoDoCorpo(corpo: unknown): ProdutoAdmin {
  const c = corpo as ProdutoEntrada;
  return produto({
    nome: c.nome,
    preco: c.preco,
    descricao: c.descricao,
    categoria: { id: c.categoria_id, nome: "Categoria" },
    subcategoria: c.subcategoria_id ? { id: c.subcategoria_id, nome: "Sub" } : null,
    selo: c.selo ?? null,
    imagem: c.imagem,
    imagens_extras: c.imagens_extras ?? [],
    disponibilidade: c.disponibilidade ?? "a_venda",
  });
}
