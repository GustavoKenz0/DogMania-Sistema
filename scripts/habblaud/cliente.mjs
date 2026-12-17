// Cliente do Habblaud para a squad do DogMania: cada papel de .agents/skills/ vira um agente externo
// (POST /api/external/events) na sala do projeto. Node puro, sem dependências. Nunca lança: com o
// Habblaud fora do ar, `enviar` devolve false e quem chama segue em frente.
import { readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Raiz do repositório; as salas das áreas ficam em <raiz>/areas/<Área>. */
export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FERRAMENTA = 'dogmania-squad';
export const ROTULO = 'Squad DogMania';
const PORTA_PADRAO = 4747;
const PRAZO_MS = 1_500;

/**
 * Área do DogMania de cada papel. O Habblaud monta uma sala por pasta (`cwd`) e dá a ela o nome da última parte do
 * caminho: cada área vira uma sala `<raiz>/areas/<Área>`. A pasta não precisa existir. Papel fora da lista vai para
 * AREA_PADRAO.
 */
export const AREAS = {
  Produto: ['product-owner', 'requirements-engineering', 'technical-writing', 'product-data-analytics', 'legal-counsel'],
  'Gestão': ['tech-lead', 'engineering-management', 'scrum-master'],
  Backend: ['senior-development', 'mid-development', 'junior-development', 'software-engineering'],
  Frontend: ['product-design'],
  Qualidade: ['qa-sdet', 'code-reviewer', 'quality-auditor'],
  Infra: ['devops-sre', 'appsec-security'],
};
export const AREA_PADRAO = 'Gestão';

export function areaDe(papel) {
  return Object.keys(AREAS).find((a) => AREAS[a].includes(papel)) ?? AREA_PADRAO;
}

/** Pasta da sala do papel (com a barra do sistema, como as sessões do Claude Code gravam). */
export function salaDe(papel, raiz = RAIZ) {
  return join(raiz, 'areas', areaDe(papel));
}

/** Papéis da squad: as pastas de .agents/skills/ que têm SKILL.md. */
export function papeis(raiz = RAIZ) {
  const base = join(raiz, '.agents', 'skills');
  try {
    return readdirSync(base, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(base, d.name, 'SKILL.md')))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}

/** "qa-sdet" -> "Qa Sdet". */
export function titulo(papel) {
  return papel
    .split('-')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export function porta(env = process.env) {
  const n = Number.parseInt(env.HABBLAUD_PORT ?? '', 10);
  return Number.isInteger(n) && n > 0 && n < 65_536 ? n : PORTA_PADRAO;
}

/** Manda um evento do papel ao Habblaud. Devolve true se ele aceitou. */
export async function enviar(papel, evento, extra = {}) {
  const corpo = {
    tool: FERRAMENTA,
    toolLabel: ROTULO,
    session: papel,
    event: evento,
    cwd: salaDe(papel),
    title: titulo(papel),
    ...extra,
  };
  try {
    const res = await fetch(`http://127.0.0.1:${porta()}/api/external/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(PRAZO_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}
