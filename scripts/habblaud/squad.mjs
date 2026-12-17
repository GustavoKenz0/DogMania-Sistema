#!/usr/bin/env node
// Põe a squad do DogMania no escritório do Habblaud e a mantém lá, mesmo sem ninguém trabalhando. Cada papel fica na
// sala da sua área do DogMania (AREAS em cliente.mjs).
//
//   node scripts/habblaud/squad.mjs          registra os papéis e renova a presença a cada 10 min (Ctrl+C tira todos)
//   node scripts/habblaud/squad.mjs --sair   tira todos os papéis do escritório e sai
//
// O Habblaud tira um agente externo sem eventos por HABBLAUD_EXTERNAL_TTL minutos (padrão 30). A renovação manda
// `start`, que não muda o estado: quem está trabalhando (pelo hook scripts/habblaud/hook.mjs) continua trabalhando.
// Se o Habblaud reiniciar, a próxima renovação traz todos de volta, ociosos.
//
// Sem process.exit() depois de um fetch: no Windows, sair à força nessa hora derruba o libuv. O Node sai sozinho
// quando não sobra timer.
import { enviar, papeis, porta } from './cliente.mjs';

const RENOVAR_MS = 10 * 60_000;
const lista = papeis();

async function todos(evento) {
  const ok = await Promise.all(lista.map((p) => enviar(p, evento)));
  return ok.filter(Boolean).length;
}

async function sair() {
  const n = await todos('end');
  console.log(`${n} de ${lista.length} papéis saíram do escritório.`);
}

async function manter() {
  let online = false;
  const renovar = async () => {
    const n = await todos('start');
    const agora = n > 0;
    if (agora !== online) {
      console.log(
        agora
          ? `Squad no escritório: ${n} de ${lista.length} papéis em http://localhost:${porta()}.`
          : `Habblaud não respondeu em http://localhost:${porta()}. Tento de novo em 10 min.`,
      );
      online = agora;
    }
  };
  await renovar();
  if (!online) console.log(`Habblaud não respondeu em http://localhost:${porta()}. Tento de novo em 10 min.`);
  const timer = setInterval(renovar, RENOVAR_MS);
  const encerrar = async () => {
    clearInterval(timer);
    console.log('');
    await sair();
  };
  process.once('SIGINT', encerrar);
  process.once('SIGTERM', encerrar);
}

if (!lista.length) {
  console.error('Nenhum papel em .agents/skills/.');
  process.exitCode = 1;
} else if (process.argv.includes('--sair')) {
  await sair();
} else {
  await manter();
}
