#!/usr/bin/env node
// Hook do Claude Code (.claude/settings.json) que mostra no Habblaud qual papel da squad está trabalhando.
//
// - Ler .agents/skills/<papel>/SKILL.md ou disparar o subagente do papel: o avatar do papel passa a trabalhar.
// - Enquanto o papel trabalha, Read/Edit/Write/Bash da sessão aparecem como atividade dele.
// - Subagente terminou (PostToolUse do Agent em primeiro plano, ou SubagentStop): o papel volta a ficar ocioso.
// - Fim do turno (Stop): todos os papéis que esta sessão pôs para trabalhar voltam a ficar ociosos.
//
// Nunca falha nem bloqueia: qualquer erro, ou o Habblaud fora do ar, sai com 0 e sem saída.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { enviar, papeis } from './cliente.mjs';

/** Subagentes do plugin agent-skills que fazem o trabalho de um papel da squad (CLAUDE.md, tabela das etapas). */
const SUBAGENTE_PARA_PAPEL = {
  'code-reviewer': 'code-reviewer',
  'security-auditor': 'appsec-security',
  'test-engineer': 'qa-sdet',
  'accessibility-auditor': 'product-design',
  'web-performance-auditor': 'product-design',
};
const FERRAMENTAS_DE_ATIVIDADE = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'Bash']);
const ESTADO = join(tmpdir(), 'habblaud-dogmania-squad.json');

const SKILL_RE = /[\\/]\.agents[\\/]skills[\\/]([\w-]+)[\\/]SKILL\.md$/i;

/** Papéis citados num texto, como palavra inteira ("qa-sdet", não "qa-sdet-x"). */
function citados(texto, lista) {
  if (typeof texto !== 'string' || !texto) return [];
  return lista.filter((p) => new RegExp(`(^|[^\\w-])${p}($|[^\\w-])`, 'i').test(texto));
}

/** O papel de uma chamada do Agent: pelo tipo do subagente, pela descrição ou, se só citar um, pelo prompt. */
export function papelDoAgente(input, lista) {
  const tipo = String(input?.subagent_type ?? '').split(':').pop();
  if (lista.includes(tipo)) return tipo;
  if (SUBAGENTE_PARA_PAPEL[tipo] && lista.includes(SUBAGENTE_PARA_PAPEL[tipo])) return SUBAGENTE_PARA_PAPEL[tipo];
  const naDescricao = citados(input?.description, lista);
  if (naDescricao.length) return naDescricao[0];
  const noPrompt = citados(input?.prompt, lista);
  return noPrompt.length === 1 ? noPrompt[0] : undefined;
}

/** O papel cujo SKILL.md está sendo lido. */
export function papelDoArquivo(caminho, lista) {
  const m = SKILL_RE.exec(String(caminho ?? ''));
  return m && lista.includes(m[1]) ? m[1] : undefined;
}

/**
 * O que mandar ao Habblaud para uma entrada de hook, dado quais papéis cada sessão pôs para trabalhar.
 * Devolve os eventos e o novo estado ({papel: [sessionIds]}); função pura, testada em hook.test.mjs.
 */
export function decidir(entrada, lista, estado) {
  const sessao = String(entrada?.session_id ?? '?');
  const novo = Object.fromEntries(Object.entries(estado).map(([p, s]) => [p, [...s]]));
  const eventos = [];
  const trabalhando = (p) => (novo[p] ?? []).length > 0;
  const marcar = (p) => {
    novo[p] = [...new Set([...(novo[p] ?? []), sessao])];
  };
  const soltar = (p) => {
    novo[p] = (novo[p] ?? []).filter((s) => s !== sessao);
    if (!novo[p].length) {
      delete novo[p];
      eventos.push({ papel: p, evento: 'idle' });
    }
  };
  const meus = () => Object.keys(novo).filter((p) => novo[p].includes(sessao));

  const nome = entrada?.hook_event_name;
  const ferramenta = entrada?.tool_name;
  const input = entrada?.tool_input ?? {};

  if (nome === 'PreToolUse' && ferramenta === 'Agent') {
    const p = papelDoAgente(input, lista);
    if (p) {
      marcar(p);
      eventos.push({ papel: p, evento: 'prompt', extra: { text: input.description || 'Subagente da squad' } });
    }
  } else if (nome === 'PostToolUse' && ferramenta === 'Agent') {
    const p = papelDoAgente(input, lista);
    if (p && !input.run_in_background && trabalhando(p)) soltar(p);
  } else if (nome === 'PreToolUse' && FERRAMENTAS_DE_ATIVIDADE.has(ferramenta)) {
    const p = ferramenta === 'Read' ? papelDoArquivo(input.file_path, lista) : undefined;
    if (p) {
      marcar(p);
      eventos.push({ papel: p, evento: 'prompt', extra: { text: `Assumiu o papel ${p}` } });
    } else {
      for (const m of meus()) eventos.push({ papel: m, evento: 'activity', extra: { toolName: ferramenta, input } });
    }
  } else if (nome === 'SubagentStop') {
    const p = papelDoAgente({ subagent_type: entrada?.agent_type }, lista);
    if (p && trabalhando(p)) soltar(p);
  } else if (nome === 'Stop') {
    for (const m of meus()) soltar(m);
  }
  return { eventos, estado: novo };
}

function lerEstado() {
  try {
    const j = JSON.parse(readFileSync(ESTADO, 'utf8'));
    return j && typeof j === 'object' && !Array.isArray(j) ? j : {};
  } catch {
    return {};
  }
}

async function main() {
  const entrada = JSON.parse(readFileSync(0, 'utf8'));
  const { eventos, estado } = decidir(entrada, papeis(), lerEstado());
  if (eventos.length || JSON.stringify(estado) !== JSON.stringify(lerEstado())) writeFileSync(ESTADO, JSON.stringify(estado));
  await Promise.all(eventos.map((e) => enviar(e.papel, e.evento, e.extra)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // exitCode, e não process.exit(): no Windows, sair à força com a entrada padrão aberta derruba o libuv.
  main()
    .catch(() => {})
    .finally(() => {
      process.exitCode = 0;
    });
}
