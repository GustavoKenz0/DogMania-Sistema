/**
 * Cliente HTTP único da tela. Traduz respostas no esquema `Erro` do contrato v0
 * (docs/api/openapi-v0.json) e separa "serviço fora do ar" de erro comum (F17).
 */
import type { components } from "./esquema";

export type ErroDto = components["schemas"]["Erro"];
export type ErroCampo = components["schemas"]["ErroCampo"];

export type TipoErroApi =
  | "indisponivel"
  | "nao_autenticado"
  | "proibido"
  | "nao_encontrado"
  | "dados_invalidos"
  | "conflito"
  | "muitas_tentativas"
  | "erro";

export class ErroApi extends Error {
  readonly tipo: TipoErroApi;
  readonly status: number | null;
  readonly codigo: string | null;
  readonly campos: ErroCampo[];

  constructor(
    tipo: TipoErroApi,
    mensagem: string,
    status: number | null = null,
    codigo: string | null = null,
    campos: ErroCampo[] = [],
  ) {
    super(mensagem);
    this.name = "ErroApi";
    this.tipo = tipo;
    this.status = status;
    this.codigo = codigo;
    this.campos = campos;
  }
}

type Metodo = "GET" | "POST" | "PUT" | "DELETE";
type ValorQuery = string | number | boolean | null | undefined;

export interface OpcoesPedido {
  metodo?: Metodo;
  corpo?: unknown;
  query?: Record<string, ValorQuery>;
  csrf?: string;
  cabecalhos?: Record<string, string>;
  sinal?: AbortSignal;
}

const MENSAGEM_PADRAO = "Algo deu errado. Tente novamente.";
const STATUS_INDISPONIVEL = new Set([502, 503, 504]);

function tipoPorStatus(status: number): TipoErroApi {
  if (STATUS_INDISPONIVEL.has(status)) return "indisponivel";
  switch (status) {
    case 401:
      return "nao_autenticado";
    case 403:
      return "proibido";
    case 404:
      return "nao_encontrado";
    case 409:
      return "conflito";
    case 422:
      return "dados_invalidos";
    case 429:
      return "muitas_tentativas";
    default:
      return "erro";
  }
}

function montarUrl(caminho: string, query?: Record<string, ValorQuery>): string {
  if (!query) return caminho;
  const parametros = new URLSearchParams();
  for (const [chave, valor] of Object.entries(query)) {
    if (valor !== undefined && valor !== null && valor !== "") parametros.set(chave, String(valor));
  }
  const texto = parametros.toString();
  return texto ? `${caminho}?${texto}` : caminho;
}

async function lerErro(resposta: Response): Promise<ErroApi> {
  const tipo = tipoPorStatus(resposta.status);
  try {
    const corpo = (await resposta.json()) as Partial<ErroDto>;
    return new ErroApi(
      tipo,
      corpo.mensagem ?? MENSAGEM_PADRAO,
      resposta.status,
      corpo.codigo ?? null,
      corpo.campos ?? [],
    );
  } catch {
    return new ErroApi(tipo, MENSAGEM_PADRAO, resposta.status);
  }
}

export async function pedir<T>(caminho: string, opcoes: OpcoesPedido = {}): Promise<T> {
  const cabecalhos = new Headers({ Accept: "application/json", ...opcoes.cabecalhos });
  if (opcoes.corpo !== undefined) cabecalhos.set("Content-Type", "application/json");
  if (opcoes.csrf) cabecalhos.set("X-CSRF-Token", opcoes.csrf);

  let resposta: Response;
  try {
    resposta = await fetch(montarUrl(caminho, opcoes.query), {
      method: opcoes.metodo ?? "GET",
      headers: cabecalhos,
      body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
      credentials: "same-origin",
      signal: opcoes.sinal,
    });
  } catch (erro) {
    if (erro instanceof DOMException && erro.name === "AbortError") throw erro;
    throw new ErroApi("indisponivel", "Não foi possível falar com a loja agora.");
  }

  if (!resposta.ok) throw await lerErro(resposta);
  if (resposta.status === 204) return undefined as T;
  // 202 e afins podem vir sem corpo: isso é sucesso, não erro de leitura.
  const texto = await resposta.text();
  return (texto ? JSON.parse(texto) : undefined) as T;
}
