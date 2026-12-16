import type { EstadoRecurso } from "../hooks/useRecurso";

/**
 * RF-CLI-09 e decisão do tech-lead (ADR-004, 2.4): no catálogo e no produto, falha e serviço
 * fora do ar (503 ou rede) mostram a mesma frase de disponibilidade, com nova tentativa e
 * WhatsApp. Nunca parecem lista vazia nem "não encontrado".
 */
export function comMensagemDeDisponibilidade<T>(
  estado: EstadoRecurso<T>,
  mensagem: string,
): EstadoRecurso<T> {
  return estado.tipo === "falha" || estado.tipo === "indisponivel"
    ? { tipo: "falha", mensagem }
    : estado;
}
