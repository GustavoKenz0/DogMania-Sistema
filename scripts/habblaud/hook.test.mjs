// node --test scripts/habblaud/hook.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decidir, papelDoAgente, papelDoArquivo } from './hook.mjs';
import { papeis, titulo } from './cliente.mjs';

const LISTA = ['appsec-security', 'code-reviewer', 'product-design', 'qa-sdet', 'tech-lead'];

test('papéis vêm das pastas de .agents/skills', () => {
  const lista = papeis();
  assert.ok(lista.includes('qa-sdet'));
  assert.ok(lista.includes('tech-lead'));
});

test('título do avatar', () => {
  assert.equal(titulo('qa-sdet'), 'Qa Sdet');
});

test('papel pelo tipo do subagente, com ou sem prefixo do plugin', () => {
  assert.equal(papelDoAgente({ subagent_type: 'agent-skills:code-reviewer' }, LISTA), 'code-reviewer');
  assert.equal(papelDoAgente({ subagent_type: 'agent-skills:security-auditor' }, LISTA), 'appsec-security');
  assert.equal(papelDoAgente({ subagent_type: 'agent-skills:test-engineer' }, LISTA), 'qa-sdet');
  assert.equal(papelDoAgente({ subagent_type: 'tech-lead' }, LISTA), 'tech-lead');
});

test('papel pela descrição; pelo prompt só se ele citar um papel', () => {
  assert.equal(papelDoAgente({ subagent_type: 'general-purpose', description: 'DoR do tech-lead' }, LISTA), 'tech-lead');
  assert.equal(papelDoAgente({ subagent_type: 'general-purpose', prompt: 'Atue como qa-sdet' }, LISTA), 'qa-sdet');
  assert.equal(papelDoAgente({ subagent_type: 'general-purpose', prompt: 'qa-sdet e tech-lead' }, LISTA), undefined);
  assert.equal(papelDoAgente({ subagent_type: 'Explore', description: 'achar o arquivo' }, LISTA), undefined);
  assert.equal(papelDoAgente({ subagent_type: 'general-purpose', description: 'qa-sdet-extra' }, LISTA), undefined);
});

test('papel pelo SKILL.md lido, com barras do Windows ou não', () => {
  assert.equal(papelDoArquivo('C:\\x\\DogMania\\.agents\\skills\\qa-sdet\\SKILL.md', LISTA), 'qa-sdet');
  assert.equal(papelDoArquivo('/x/.agents/skills/tech-lead/SKILL.md', LISTA), 'tech-lead');
  assert.equal(papelDoArquivo('/x/.agents/skills/qa-sdet/outro.md', LISTA), undefined);
  assert.equal(papelDoArquivo('/x/.agents/skills/desconhecido/SKILL.md', LISTA), undefined);
});

test('ler o SKILL.md põe o papel para trabalhar e as ferramentas viram atividade dele', () => {
  const ler = { hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Read', tool_input: { file_path: '/r/.agents/skills/qa-sdet/SKILL.md' } };
  const a = decidir(ler, LISTA, {});
  assert.deepEqual(a.estado, { 'qa-sdet': ['s1'] });
  assert.equal(a.eventos[0].evento, 'prompt');

  const editar = { hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Edit', tool_input: { file_path: '/r/x.py' } };
  const b = decidir(editar, LISTA, a.estado);
  assert.deepEqual(b.eventos, [{ papel: 'qa-sdet', evento: 'activity', extra: { toolName: 'Edit', input: { file_path: '/r/x.py' } } }]);

  const outra = decidir({ ...editar, session_id: 's2' }, LISTA, a.estado);
  assert.deepEqual(outra.eventos, []);
});

test('Stop deixa ociosos os papéis da sessão, menos os que outra sessão ainda usa', () => {
  const estado = { 'qa-sdet': ['s1'], 'tech-lead': ['s1', 's2'] };
  const r = decidir({ hook_event_name: 'Stop', session_id: 's1' }, LISTA, estado);
  assert.deepEqual(r.eventos, [{ papel: 'qa-sdet', evento: 'idle' }]);
  assert.deepEqual(r.estado, { 'tech-lead': ['s2'] });
});

test('subagente em primeiro plano: trabalha no Pre e fica ocioso no Post', () => {
  const input = { subagent_type: 'agent-skills:code-reviewer', description: 'Revisão do lote' };
  const pre = decidir({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Agent', tool_input: input }, LISTA, {});
  assert.deepEqual(pre.eventos, [{ papel: 'code-reviewer', evento: 'prompt', extra: { text: 'Revisão do lote' } }]);
  const post = decidir({ hook_event_name: 'PostToolUse', session_id: 's1', tool_name: 'Agent', tool_input: input }, LISTA, pre.estado);
  assert.deepEqual(post.eventos, [{ papel: 'code-reviewer', evento: 'idle' }]);
  assert.deepEqual(post.estado, {});
});

test('subagente em segundo plano só fica ocioso no SubagentStop', () => {
  const input = { subagent_type: 'agent-skills:test-engineer', description: 'Testes', run_in_background: true };
  const pre = decidir({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Agent', tool_input: input }, LISTA, {});
  const post = decidir({ hook_event_name: 'PostToolUse', session_id: 's1', tool_name: 'Agent', tool_input: input }, LISTA, pre.estado);
  assert.deepEqual(post.eventos, []);
  const fim = decidir({ hook_event_name: 'SubagentStop', session_id: 's1', agent_type: 'agent-skills:test-engineer' }, LISTA, post.estado);
  assert.deepEqual(fim.eventos, [{ papel: 'qa-sdet', evento: 'idle' }]);
});

test('cada papel da squad tem uma área, e a sala é <raiz>/areas/<Área>', async () => {
  const { AREAS, areaDe, salaDe } = await import('./cliente.mjs');
  const semArea = papeis().filter((p) => !Object.values(AREAS).flat().includes(p));
  assert.deepEqual(semArea, []);
  assert.equal(areaDe('qa-sdet'), 'Qualidade');
  assert.equal(areaDe('papel-novo'), 'Gestão');
  assert.match(salaDe('devops-sre', '/r'), /^[\\/]r[\\/]areas[\\/]Infra$/);
});
