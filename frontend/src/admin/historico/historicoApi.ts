/**
 * Consulta do Histórico de alterações (F14 · RN-38), no formato do contrato congelado
 * `GET /api/admin/auditoria` (PaginaAuditoria). Também traz os textos e os filtros da tela.
 */
import { ErroApi, pedir } from "../../api/cliente";
import type { components } from "../../api/esquema";
import { formatarPreco } from "../../catalogo/formatos";

export type RegistroAuditoria = components["schemas"]["RegistroAuditoria"];
export type PaginaAuditoria = components["schemas"]["PaginaAuditoria"];
export type AcaoAuditoria = components["schemas"]["AcaoAuditoria"];
export type TipoItemAuditoria = components["schemas"]["TipoItemAuditoria"];
type Papel = components["schemas"]["Papel"];

/** "Indisponível" do painel: sem o texto do site público (WhatsApp) e distinto do monitoramento. */
export const PAINEL_INDISPONIVEL = {
  mensagem: "O servidor da loja não respondeu agora.",
  descricao: "Tente de novo em instantes.",
};

/** RN-38: cada registro é guardado por 14 dias. */
export const DIAS_RETENCAO = 14;

export const ROTULO_ACAO: Record<AcaoAuditoria, string> = {
  criacao: "Cadastro",
  edicao: "Edição",
  disponibilidade: "Mudança de disponibilidade",
  exclusao: "Exclusão",
};

export const ROTULO_TIPO: Record<TipoItemAuditoria, string> = {
  produto: "Produto",
  categoria: "Categoria",
  subcategoria: "Subcategoria",
};

export const ROTULO_PAPEL: Record<Papel, string> = {
  ADMIN: "Conta ADMIN",
  SUPER_ADMIN: "Conta SUPER_ADMIN",
};

/**
 * Rótulo de um mapa fixo sem herdar do protótipo: chaves como "__proto__", "constructor" ou
 * "toString" vindas do servidor não podem virar objeto ou função na tela.
 */
export function rotuloDe(mapa: Readonly<Record<string, string>>, chave: string): string | undefined {
  return Object.hasOwn(mapa, chave) ? mapa[chave] : undefined;
}

const ACOES = Object.keys(ROTULO_ACAO) as AcaoAuditoria[];
const TIPOS = Object.keys(ROTULO_TIPO) as TipoItemAuditoria[];

// ---------- datas (fuso de Brasília) ----------

const FUSO = "America/Sao_Paulo";
/**
 * Brasília não tem horário de verão desde 2019: o deslocamento é fixo. Os limites do filtro
 * vão com ele explícito para o servidor não interpretar o dia em UTC.
 */
const DESLOCAMENTO = "-03:00";

const FORMATO_DATA_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: FUSO,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const FORMATO_DIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "2026-12-16T17:30:00Z" → "16/12/2026, 14:30" (horário de Brasília). */
export function formatarDataHora(iso: string): string {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? "data desconhecida" : FORMATO_DATA_HORA.format(data);
}

/** Dia (AAAA-MM-DD) do instante no calendário de Brasília. */
export function dataEmBrasilia(instante: Date): string {
  return FORMATO_DIA.format(instante);
}

/** "2026-12-02" → "02/12/2026". */
function diaPtBr(dia: string): string {
  const [ano, mes, d] = dia.split("-");
  return `${d}/${mes}/${ano}`;
}

/** Primeiro e último dia que podem ter registros: os últimos 14 dias até hoje. */
export function limitesPeriodo(agora: Date): { min: string; max: string } {
  const inicio = new Date(agora.getTime() - DIAS_RETENCAO * 24 * 60 * 60 * 1000);
  return { min: dataEmBrasilia(inicio), max: dataEmBrasilia(agora) };
}

// ---------- filtros ----------

export interface FiltrosHistorico {
  de?: string;
  ate?: string;
  acao?: AcaoAuditoria;
  tipo?: TipoItemAuditoria;
  /** Um produto, categoria ou subcategoria específico (item_id do contrato). */
  item?: string;
  pagina: number;
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Formato AAAA-MM-DD e dia que existe no calendário (2027-02-30 não existe). */
function diaValido(valor: string | null): valor is string {
  if (!valor || !DIA.test(valor)) return false;
  const [ano, mes, dia] = valor.split("-").map(Number) as [number, number, number];
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return (
    data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia
  );
}

export interface ErrosPeriodo {
  de?: string;
  ate?: string;
}

/** Mesmas regras no formulário e no endereço; vazio significa "sem limite". */
export function validarPeriodo(de: string, ate: string, agora: Date): ErrosPeriodo {
  const { min, max } = limitesPeriodo(agora);
  const erros: ErrosPeriodo = {};
  const foraDaJanela = `O histórico guarda só os últimos ${DIAS_RETENCAO} dias (desde ${diaPtBr(min)}).`;
  if (de && (!diaValido(de) || de < min)) erros.de = foraDaJanela;
  else if (de && de > max) erros.de = "A data inicial não pode ser depois de hoje.";
  if (ate && (!diaValido(ate) || ate < min)) erros.ate = foraDaJanela;
  else if (ate && ate > max) erros.ate = "A data final não pode ser depois de hoje.";
  if (!erros.de && !erros.ate && de && ate && de > ate) {
    erros.de = "A data inicial precisa ser igual ou anterior à final.";
  }
  return erros;
}

/**
 * Filtros do endereço (F17): valores inválidos são ignorados (a tela avisa, ver
 * `periodoIgnorado`). `agora` deve ser o instante desta leitura, nunca o da abertura da tela,
 * para a janela de 14 dias acompanhar a virada do dia. Cada data vale por si: uma final
 * inválida não derruba uma inicial válida. Período invertido descarta as duas.
 */
export function lerFiltros(params: URLSearchParams, agora: Date): FiltrosHistorico {
  const filtros: FiltrosHistorico = { pagina: 1 };
  const de = params.get("de") ?? "";
  const ate = params.get("ate") ?? "";
  const deValido = Boolean(de) && !validarPeriodo(de, "", agora).de;
  const ateValido = Boolean(ate) && !validarPeriodo("", ate, agora).ate;
  const invertido = deValido && ateValido && de > ate;
  if (deValido && !invertido) filtros.de = de;
  if (ateValido && !invertido) filtros.ate = ate;
  const acao = params.get("acao");
  if (acao && (ACOES as string[]).includes(acao)) filtros.acao = acao as AcaoAuditoria;
  const tipo = params.get("tipo");
  if (tipo && (TIPOS as string[]).includes(tipo)) filtros.tipo = tipo as TipoItemAuditoria;
  const item = params.get("item");
  if (item && UUID.test(item)) filtros.item = item;
  const pagina = Number(params.get("pagina"));
  if (Number.isInteger(pagina) && pagina > 1) filtros.pagina = pagina;
  return filtros;
}

export function escreverFiltros(filtros: FiltrosHistorico): URLSearchParams {
  const params = new URLSearchParams();
  if (filtros.de) params.set("de", filtros.de);
  if (filtros.ate) params.set("ate", filtros.ate);
  if (filtros.acao) params.set("acao", filtros.acao);
  if (filtros.tipo) params.set("tipo", filtros.tipo);
  if (filtros.item) params.set("item", filtros.item);
  if (filtros.pagina > 1) params.set("pagina", String(filtros.pagina));
  return params;
}

/** O endereço trazia uma data que não pôde ser usada: a tela avisa em vez de descartar calada. */
export function periodoIgnorado(params: URLSearchParams, filtros: FiltrosHistorico): boolean {
  return Boolean((params.get("de") && !filtros.de) || (params.get("ate") && !filtros.ate));
}

export function temFiltro(filtros: FiltrosHistorico): boolean {
  return Boolean(filtros.de || filtros.ate || filtros.acao || filtros.tipo || filtros.item);
}

/** Parâmetros de `GET /api/admin/auditoria`: o dia inteiro no horário de Brasília. */
export function paraConsulta(filtros: FiltrosHistorico): Record<string, string | number> {
  const consulta: Record<string, string | number> = {};
  if (filtros.de) consulta.inicio = `${filtros.de}T00:00:00${DESLOCAMENTO}`;
  if (filtros.ate) consulta.fim = `${filtros.ate}T23:59:59.999${DESLOCAMENTO}`;
  if (filtros.acao) consulta.acao = filtros.acao;
  if (filtros.tipo) consulta.tipo_item = filtros.tipo;
  if (filtros.item) consulta.item_id = filtros.item;
  consulta.pagina = filtros.pagina;
  return consulta;
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

const CAMPOS_TEXTO = [
  "id",
  "ocorrido_em",
  "conta_papel",
  "acao",
  "tipo_item",
  "item_id",
  "item_nome",
] as const;

function registroValido(valor: unknown): boolean {
  if (!ehObjeto(valor)) return false;
  if (!CAMPOS_TEXTO.every((campo) => typeof valor[campo] === "string")) return false;
  return [valor.antes, valor.depois].every((v) => v === null || ehObjeto(v));
}

/** Confere a forma de PaginaAuditoria. Corpo inesperado é falha, nunca lista nem "carregando". */
export function lerPaginaAuditoria(dados: unknown): PaginaAuditoria {
  const valido =
    ehObjeto(dados) &&
    Array.isArray(dados.itens) &&
    [dados.total, dados.pagina, dados.tamanho, dados.total_paginas].every(Number.isInteger) &&
    dados.itens.every(registroValido);
  if (!valido) throw new ErroApi("erro", "Resposta inesperada do histórico.");
  return dados as unknown as PaginaAuditoria;
}

export async function consultarAuditoria(
  filtros: FiltrosHistorico,
  sinal?: AbortSignal,
): Promise<PaginaAuditoria> {
  const dados = await pedir<unknown>("/api/admin/auditoria", {
    query: paraConsulta(filtros),
    sinal,
  });
  return lerPaginaAuditoria(dados);
}

// ---------- antes e depois ----------

export interface Diferenca {
  campo: string;
  rotulo: string;
  /** null quando o campo não tinha valor (ex.: cadastro, exclusão, ligação nova). */
  antes: string | null;
  depois: string | null;
}

const ROTULO_CAMPO: Record<string, string> = {
  nome: "Nome",
  categoria: "Categoria",
  subcategoria: "Subcategoria",
  ligada_a: "Também aparece em",
  preco: "Preço",
  descricao: "Descrição",
  disponibilidade: "Disponibilidade",
  selo: "Selo",
  imagem: "Imagem",
  imagem_url: "Imagem",
  fotos_extras: "Outras fotos",
};

const ROTULO_DISPONIBILIDADE: Record<string, string> = {
  a_venda: "À venda",
  sem_estoque: "Sem estoque",
};

const DECIMAL = /^\d+(\.\d+)?$/;

function rotuloCampo(campo: string): string {
  const conhecido = rotuloDe(ROTULO_CAMPO, campo);
  if (conhecido) return conhecido;
  const texto = campo.replace(/_/g, " ").trim();
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}

/** Qualquer valor JSON vira texto legível; null quando não há valor. Nunca JSON cru. */
export function textoValor(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  if (typeof valor === "string") return valor;
  if (typeof valor === "number") return String(valor);
  if (Array.isArray(valor)) {
    const partes = valor.map(textoValor).filter((t): t is string => t !== null);
    return partes.length ? partes.join(", ") : null;
  }
  if (typeof valor === "object") {
    const objeto = valor as Record<string, unknown>;
    if (Object.hasOwn(objeto, "nome") && typeof objeto.nome === "string") return objeto.nome;
    const partes = Object.entries(objeto)
      .map(([chave, v]) => {
        const texto = textoValor(v);
        return texto === null ? null : `${chave}: ${texto}`;
      })
      .filter((t): t is string => t !== null);
    return partes.length ? partes.join("; ") : null;
  }
  return null;
}

function textoDoCampo(campo: string, valor: unknown): string | null {
  if (campo === "disponibilidade" && typeof valor === "string") {
    return rotuloDe(ROTULO_DISPONIBILIDADE, valor) ?? valor;
  }
  if (campo === "preco" && typeof valor === "string" && DECIMAL.test(valor.trim())) {
    return formatarPreco(valor);
  }
  return textoValor(valor);
}

type Valores = Record<string, unknown> | null | undefined;

/** Campos que mudaram. Em cadastro e exclusão, todos os campos do lado que existe. */
export function diferencas(antes: Valores, depois: Valores): Diferenca[] {
  const campos = [...new Set([...Object.keys(antes ?? {}), ...Object.keys(depois ?? {})])];
  const resultado: Diferenca[] = [];
  for (const campo of campos) {
    const valorAntes = antes && Object.hasOwn(antes, campo) ? antes[campo] : undefined;
    const valorDepois = depois && Object.hasOwn(depois, campo) ? depois[campo] : undefined;
    if (antes && depois && JSON.stringify(valorAntes) === JSON.stringify(valorDepois)) continue;
    resultado.push({
      campo,
      rotulo: rotuloCampo(campo),
      antes: textoDoCampo(campo, valorAntes),
      depois: textoDoCampo(campo, valorDepois),
    });
  }
  return resultado;
}
