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
  /**
   * Alteração (POST/PUT/DELETE) cujo resultado não se sabe: caiu a rede ou veio 502/504
   * depois do envio. A tela deve reler o estado antes de repetir (F17). Leituras nunca são incertas.
   */
  readonly incerto: boolean;

  constructor(
    tipo: TipoErroApi,
    mensagem: string,
    status: number | null = null,
    codigo: string | null = null,
    campos: ErroCampo[] = [],
    incerto = false,
  ) {
    super(mensagem);
    this.name = "ErroApi";
    this.tipo = tipo;
    this.status = status;
    this.codigo = codigo;
    this.campos = campos;
    this.incerto = incerto;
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
/**
 * Tempo máximo de uma chamada JSON, do envio ao fim do corpo. Sem ele, uma conexão
 * pendurada deixa a tela em "Salvando…" para sempre e para consultas periódicas.
 */
export const TEMPO_LIMITE_PEDIDO_MS = 30_000;
export const CODIGO_TEMPO_ESGOTADO = "tempo_esgotado";
const MENSAGEM_TEMPO_ESGOTADO = "A loja demorou para responder. Tente de novo.";
const STATUS_INDISPONIVEL = new Set([502, 503, 504]);
/** 503 é recusa antes de gravar (ADR-003); 502/504 podem chegar depois de o servidor gravar. */
const STATUS_RESULTADO_INCERTO = new Set([502, 504]);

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

async function lerErro(resposta: Response, escrita: boolean): Promise<ErroApi> {
  const tipo = tipoPorStatus(resposta.status);
  const incerto = escrita && STATUS_RESULTADO_INCERTO.has(resposta.status);
  try {
    const corpo = (await resposta.json()) as Partial<ErroDto>;
    return new ErroApi(
      tipo,
      corpo.mensagem ?? MENSAGEM_PADRAO,
      resposta.status,
      corpo.codigo ?? null,
      corpo.campos ?? [],
      incerto,
    );
  } catch {
    return new ErroApi(tipo, MENSAGEM_PADRAO, resposta.status, null, [], incerto);
  }
}

export async function pedir<T>(caminho: string, opcoes: OpcoesPedido = {}): Promise<T> {
  const escrita = (opcoes.metodo ?? "GET") !== "GET";
  // Um sinal só: aborta quando quem chama cancela ou quando o tempo limite passa.
  const controle = new AbortController();
  let esgotou = false;
  const relogio = setTimeout(() => {
    esgotou = true;
    controle.abort();
  }, TEMPO_LIMITE_PEDIDO_MS);
  const repassar = () => controle.abort();
  if (opcoes.sinal?.aborted) controle.abort();
  else opcoes.sinal?.addEventListener("abort", repassar);
  try {
    return await executar<T>(caminho, opcoes, controle.signal);
  } catch (erro) {
    if (esgotou && erro instanceof DOMException && erro.name === "AbortError") {
      // Escrita sem resposta: o servidor pode ter gravado. Leitura: pode repetir.
      throw new ErroApi("indisponivel", MENSAGEM_TEMPO_ESGOTADO, null, CODIGO_TEMPO_ESGOTADO, [], escrita);
    }
    throw erro;
  } finally {
    clearTimeout(relogio);
    opcoes.sinal?.removeEventListener("abort", repassar);
  }
}

async function executar<T>(caminho: string, opcoes: OpcoesPedido, sinal: AbortSignal): Promise<T> {
  const cabecalhos = new Headers({ Accept: "application/json", ...opcoes.cabecalhos });
  if (opcoes.corpo !== undefined) cabecalhos.set("Content-Type", "application/json");
  if (opcoes.csrf) cabecalhos.set("X-CSRF-Token", opcoes.csrf);
  const metodo = opcoes.metodo ?? "GET";
  const escrita = metodo !== "GET";

  let resposta: Response;
  try {
    resposta = await fetch(montarUrl(caminho, opcoes.query), {
      method: metodo,
      headers: cabecalhos,
      body: opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo),
      credentials: "same-origin",
      signal: sinal,
    });
  } catch (erro) {
    if (erro instanceof DOMException && erro.name === "AbortError") throw erro;
    throw new ErroApi("indisponivel", "Não foi possível falar com a loja agora.", null, null, [], escrita);
  }

  if (!resposta.ok) throw await lerErro(resposta, escrita);
  if (resposta.status === 204) return undefined as T;
  // 202 e afins podem vir sem corpo: isso é sucesso, não erro de leitura.
  const texto = await resposta.text();
  if (!texto) return undefined as T;
  try {
    return JSON.parse(texto) as T;
  } catch {
    // Ex.: proxy devolvendo HTML no lugar da API. É falha, nunca "lista vazia".
    throw new ErroApi("erro", MENSAGEM_PADRAO, resposta.status);
  }
}
