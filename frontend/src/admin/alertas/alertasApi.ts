/**
 * Tela de Alertas (F15 · RN-40 · RF-OPS-01), no formato do contrato congelado
 * `GET /api/admin/alertas` (PainelAlertas). A leitura é defensiva: uma resposta ambígua nunca
 * aparece como "normal" nem como recuperação (plano F15).
 */
import { ErroApi, pedir } from "../../api/cliente";
import type { components } from "../../api/esquema";

export type PainelAlertas = components["schemas"]["PainelAlertas"];
export type EventoAlerta = components["schemas"]["EventoAlerta"];
export type EstadoMonitoramento = components["schemas"]["EstadoMonitoramento"];
export type ComponenteMonitorado = components["schemas"]["ComponenteMonitorado"];
export type TipoEventoAlerta = components["schemas"]["TipoEventoAlerta"];

/** O mesmo intervalo do monitor externo previsto no Lote 3 (1 minuto). */
export const INTERVALO_ATUALIZACAO_MS = 60_000;
/** RF-OPS-01: até 30 eventos recentes. */
export const MAX_EVENTOS = 30;

export interface DescricaoEstado {
  titulo: string;
  descricao: string;
}

/** Texto próprio para cada estado: o significado nunca depende só da cor (WCAG 1.4.1). */
export const ESTADOS: Record<EstadoMonitoramento, DescricaoEstado> = {
  normal: {
    titulo: "Funcionando normalmente",
    descricao: "A última verificação não encontrou problemas.",
  },
  falha: {
    titulo: "Falha detectada",
    descricao:
      "Há um problema em aberto. Veja nos eventos abaixo o que falhou e se o e-mail ao responsável pela loja foi enviado.",
  },
  repouso: {
    titulo: "Serviço em repouso",
    descricao:
      "O serviço está em repouso no momento. Isso, sozinho, não é registrado como falha.",
  },
  desconhecido: {
    titulo: "Situação desconhecida",
    descricao:
      "Ainda não há uma verificação confiável. Isso não quer dizer que está tudo certo; tente atualizar em alguns minutos.",
  },
  nao_configurado: {
    titulo: "Monitoramento não configurado",
    descricao:
      "As falhas não estão sendo detectadas nem avisadas por e-mail. Peça a quem cuida da hospedagem para configurar o monitor e o endereço de e-mail que recebe os alertas. Essas são configurações do servidor e não ficam no painel.",
  },
  indisponivel: {
    titulo: "Monitoramento indisponível",
    descricao:
      "O serviço de monitoramento não respondeu. A situação real do site pode ser diferente; tente atualizar em alguns minutos.",
  },
};

export const ROTULO_COMPONENTE: Record<ComponenteMonitorado, string> = {
  site: "Site",
  banco: "Banco de dados",
  backup: "Cópia de segurança",
};

export const ROTULO_EVENTO: Record<TipoEventoAlerta, string> = {
  falha: "Falha",
  recuperacao: "Recuperação",
};

const ESTADOS_VALIDOS = Object.keys(ESTADOS) as EstadoMonitoramento[];
const TIPOS_EVENTO = Object.keys(ROTULO_EVENTO) as TipoEventoAlerta[];
const COMPONENTES = Object.keys(ROTULO_COMPONENTE) as ComponenteMonitorado[];

function dataValida(valor: unknown): valor is string {
  return typeof valor === "string" && !Number.isNaN(Date.parse(valor));
}

function lerEvento(valor: unknown): EventoAlerta | null {
  if (!valor || typeof valor !== "object") return null;
  const e = valor as Record<string, unknown>;
  if (typeof e.id !== "string") return null;
  if (!TIPOS_EVENTO.includes(e.tipo as TipoEventoAlerta)) return null;
  if (!COMPONENTES.includes(e.componente as ComponenteMonitorado)) return null;
  if (!dataValida(e.ocorrido_em)) return null;
  return {
    id: e.id,
    tipo: e.tipo as TipoEventoAlerta,
    componente: e.componente as ComponenteMonitorado,
    ocorrido_em: e.ocorrido_em,
    descricao: typeof e.descricao === "string" ? e.descricao : "",
    // Só "true" conta como enviado: na dúvida, a tela não promete e-mail.
    email_enviado: e.email_enviado === true,
  };
}

/** Resposta já lida, com quantos eventos fora do contrato foram deixados de fora. */
export type PainelLido = PainelAlertas & { eventosIlegiveis: number };

/** Decisão do tech-lead: 5 ciclos do monitor de 1 minuto. */
export const VERIFICACAO_VALIDA_MS = 5 * 60_000;
/** Relógios diferentes toleram 1 minuto de adiantamento; além disso, a hora é suspeita. */
export const TOLERANCIA_FUTURO_MS = 60_000;

/**
 * "Normal" só vale com verificação recente: sem hora, com mais de 5 minutos ou mais de 1 minuto
 * no futuro, vira "desconhecido". Serve na leitura e quando os dados na tela envelhecem.
 */
export function rebaixarSeVelho<T extends PainelAlertas>(painel: T, agora: Date): T {
  if (painel.estado !== "normal") return painel;
  const verificado = painel.verificado_em ? Date.parse(painel.verificado_em) : Number.NaN;
  const idade = agora.getTime() - verificado;
  const confiavel =
    !Number.isNaN(verificado) && idade <= VERIFICACAO_VALIDA_MS && -idade <= TOLERANCIA_FUTURO_MS;
  return confiavel ? painel : { ...painel, estado: "desconhecido" };
}

/**
 * Normaliza a resposta. Corpo que não é um painel é falha de leitura, nunca "normal". Eventos
 * fora do contrato não somem calados: são contados, e "normal" vira "desconhecido" (uma falha
 * conhecida continua falha, para não esconder um problema).
 */
export function lerPainel(dados: unknown, agora: Date = new Date()): PainelLido {
  if (!dados || typeof dados !== "object" || !Array.isArray((dados as PainelAlertas).eventos)) {
    throw new ErroApi("erro", "Resposta inesperada do servidor de alertas.");
  }
  const bruto = dados as Record<string, unknown>;
  const verificado = dataValida(bruto.verificado_em) ? bruto.verificado_em : null;
  let estado: EstadoMonitoramento = ESTADOS_VALIDOS.includes(bruto.estado as EstadoMonitoramento)
    ? (bruto.estado as EstadoMonitoramento)
    : "desconhecido";
  const brutos = bruto.eventos as unknown[];
  const legiveis = brutos.map(lerEvento).filter((e): e is EventoAlerta => e !== null);
  const eventosIlegiveis = brutos.length - legiveis.length;
  if (estado === "normal" && eventosIlegiveis > 0) estado = "desconhecido";
  const eventos = legiveis
    .sort((a, b) => Date.parse(b.ocorrido_em) - Date.parse(a.ocorrido_em))
    .slice(0, MAX_EVENTOS);
  return rebaixarSeVelho({ estado, verificado_em: verificado, eventos, eventosIlegiveis }, agora);
}

export async function obterAlertas(sinal?: AbortSignal): Promise<PainelLido> {
  return lerPainel(await pedir<unknown>("/api/admin/alertas", { sinal }));
}
