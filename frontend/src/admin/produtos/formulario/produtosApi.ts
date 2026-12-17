/** Chamadas do cadastro, da edição e do envio de imagem (F09, F10, F13), no formato do contrato v0. */
import { CODIGO_TEMPO_ESGOTADO, ErroApi, pedir } from "../../../api/cliente";
import type { ErroDto, TipoErroApi } from "../../../api/cliente";
import type { ImagemEnviada, ProdutoAdmin, ProdutoEntrada } from "./estadoFormulario";

const BASE = "/api/admin/produtos";
const IMAGENS = "/api/admin/imagens";

export function obterProdutoAdmin(id: string, sinal?: AbortSignal): Promise<ProdutoAdmin> {
  return pedir<ProdutoAdmin>(`${BASE}/${encodeURIComponent(id)}`, { sinal });
}

/** RNF-21: a mesma `chave` em reenvios da mesma tentativa faz o servidor devolver o mesmo produto. */
export function cadastrarProduto(
  csrf: string,
  chave: string,
  corpo: ProdutoEntrada,
): Promise<ProdutoAdmin> {
  return pedir<ProdutoAdmin>(BASE, {
    metodo: "POST",
    csrf,
    corpo,
    cabecalhos: { "Idempotency-Key": chave },
  });
}

export function editarProduto(csrf: string, id: string, corpo: ProdutoEntrada): Promise<ProdutoAdmin> {
  return pedir<ProdutoAdmin>(`${BASE}/${encodeURIComponent(id)}`, { metodo: "PUT", csrf, corpo });
}

export function novaChaveIdempotencia(): string {
  return crypto.randomUUID();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O id do endereço só vira pedido se for um UUID (o contrato exige `format: uuid`). */
export function idValido(id: string | undefined): id is string {
  return typeof id === "string" && UUID.test(id);
}

function tipoPorStatus(status: number): TipoErroApi {
  if (status === 502 || status === 503 || status === 504) return "indisponivel";
  switch (status) {
    case 401:
      return "nao_autenticado";
    case 403:
      return "proibido";
    case 404:
      return "nao_encontrado";
    case 409:
      return "conflito";
    case 413:
    case 422:
      return "dados_invalidos";
    case 429:
      return "muitas_tentativas";
    default:
      return "erro";
  }
}

const MENSAGEM_PADRAO = "Não foi possível enviar a imagem. Tente novamente.";
/** 5 MB numa conexão lenta de celular cabem com folga em 2 minutos. */
const TEMPO_MAXIMO_ENVIO_MS = 120_000;
export { CODIGO_TEMPO_ESGOTADO };

function erroDaResposta(status: number, texto: string): ErroApi {
  let corpo: Partial<ErroDto> = {};
  try {
    corpo = JSON.parse(texto) as Partial<ErroDto>;
  } catch {
    // Corpo vazio ou HTML de proxy: fica a mensagem padrão.
  }
  return new ErroApi(
    tipoPorStatus(status),
    typeof corpo.mensagem === "string" ? corpo.mensagem : MENSAGEM_PADRAO,
    status,
    typeof corpo.codigo === "string" ? corpo.codigo : null,
    Array.isArray(corpo.campos) ? corpo.campos : [],
  );
}

function imagemValida(dados: unknown): dados is ImagemEnviada {
  if (typeof dados !== "object" || dados === null) return false;
  const { chave, url } = dados as Record<string, unknown>;
  return typeof chave === "string" && chave.length > 0 && typeof url === "string" && url.length > 0;
}

interface OpcoesEnvio {
  /** Porcentagem enviada, de 0 a 100. */
  aoProgresso?: (porcentagem: number) => void;
  sinal?: AbortSignal;
}

/**
 * POST /api/admin/imagens (multipart, campo `arquivo`). Usa XMLHttpRequest porque o fetch não
 * informa o progresso do envio. Só resolve com a chave confirmada pelo servidor (201).
 */
export function enviarImagem(
  csrf: string,
  arquivo: File,
  { aoProgresso, sinal }: OpcoesEnvio = {},
): Promise<ImagemEnviada> {
  return new Promise((resolver, rejeitar) => {
    if (sinal?.aborted) {
      rejeitar(new DOMException("Envio cancelado", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", IMAGENS);
    xhr.timeout = TEMPO_MAXIMO_ENVIO_MS;
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("X-CSRF-Token", csrf);
    xhr.upload.onprogress = (evento) => {
      if (evento.lengthComputable && evento.total > 0) {
        aoProgresso?.(Math.min(100, Math.round((evento.loaded / evento.total) * 100)));
      }
    };
    const cancelar = () => xhr.abort();
    sinal?.addEventListener("abort", cancelar, { once: true });
    const terminar = () => sinal?.removeEventListener("abort", cancelar);

    xhr.onload = () => {
      terminar();
      // O contrato responde 201; qualquer outro status, mesmo 2xx, não confirma o envio.
      if (xhr.status !== 201) {
        if (xhr.status >= 200 && xhr.status < 300) {
          rejeitar(new ErroApi("erro", MENSAGEM_PADRAO, xhr.status));
          return;
        }
        rejeitar(erroDaResposta(xhr.status, xhr.responseText));
        return;
      }
      try {
        const dados: unknown = JSON.parse(xhr.responseText);
        if (imagemValida(dados)) {
          resolver({ chave: dados.chave, url: dados.url });
          return;
        }
      } catch {
        // cai no erro abaixo
      }
      rejeitar(new ErroApi("erro", MENSAGEM_PADRAO, xhr.status));
    };
    xhr.onerror = () => {
      terminar();
      rejeitar(new ErroApi("indisponivel", "Não foi possível falar com a loja agora.", null, null, [], true));
    };
    xhr.ontimeout = () => {
      terminar();
      rejeitar(
        new ErroApi(
          "indisponivel",
          "O envio da imagem demorou demais. Confira a conexão e tente de novo.",
          null,
          CODIGO_TEMPO_ESGOTADO,
          [],
          true,
        ),
      );
    };
    xhr.onabort = () => {
      terminar();
      rejeitar(new DOMException("Envio cancelado", "AbortError"));
    };

    const formulario = new FormData();
    formulario.append("arquivo", arquivo, arquivo.name);
    xhr.send(formulario);
  });
}
