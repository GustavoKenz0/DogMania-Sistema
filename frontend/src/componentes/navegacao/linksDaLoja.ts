/**
 * Links externos montados com os dados oficiais da loja (GET /api/loja, RN-35).
 * appsec: só https de domínios esperados; qualquer outro valor é descartado (F01, F02, ADR-006).
 */
import type { components } from "../../api/esquema";

type DadosLoja = components["schemas"]["DadosLoja"];
export type DadosLojaLinks = Pick<DadosLoja, "whatsapp" | "link_whatsapp" | "endereco" | "cidade" | "uf" | "cep">;

const HOSTS_WHATSAPP = new Set(["wa.me", "api.whatsapp.com"]);

function urlHttpsConfiavel(valor: string, hosts: ReadonlySet<string>): boolean {
  try {
    const url = new URL(valor);
    return url.protocol === "https:" && hosts.has(url.hostname);
  } catch {
    return false;
  }
}

export function linkWhatsapp(loja: DadosLojaLinks): string | null {
  if (urlHttpsConfiavel(loja.link_whatsapp, HOSTS_WHATSAPP)) return loja.link_whatsapp;
  const digitos = loja.whatsapp.replace(/\D/g, "");
  return /^\d{10,15}$/.test(digitos) ? `https://wa.me/${digitos}` : null;
}

/** O contrato não traz link de mapa; a busca do Google Maps pelo endereço oficial dispensa chave (ADR-006). */
export function linkMapa(loja: DadosLojaLinks): string {
  const consulta = `${loja.endereco}, ${loja.cidade} - ${loja.uf}, ${loja.cep}`;
  const parametros = new URLSearchParams({ api: "1", query: consulta });
  return `https://www.google.com/maps/search/?${parametros.toString()}`;
}
