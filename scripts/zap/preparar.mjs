// Prepara uma varredura: contrato com ids reais do ambiente descartável e, no painel, sessão e CSRF.
// O ZAP não expande variáveis de ambiente nas regras do replacer e, sem exemplos, manda "produto_id"
// literal nas rotas. Sem este passo a varredura "passa" só com 401 e 422, sem chegar às rotas.
// Uso interno de varrer.sh: node preparar.mjs publico|painel PASTA
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [plano, pasta] = process.argv.slice(2);
const BASE = "https://localhost:8443"; // só a própria máquina
const raiz = new URL("../../", import.meta.url);
const contrato = JSON.parse(readFileSync(new URL("docs/api/openapi-v0.json", raiz), "utf8"));
let yaml = readFileSync(new URL(`scripts/zap/${plano}.yaml`, raiz), "utf8");

async function api(caminho, opcoes = {}) {
  const r = await fetch(BASE + caminho, opcoes);
  if (!r.ok) throw new Error(`${opcoes.method ?? "GET"} ${caminho}: ${r.status}`);
  return r;
}

const produto = (await (await api("/api/produtos")).json()).itens[0];
const categorias = await (await api("/api/categorias")).json();
const categoria = categorias.find((c) => c.subcategorias.length > 0);
const ids = { produto_id: produto.id, categoria_id: categoria.id, subcategoria_id: categoria.subcategorias[0].id };
let paraExcluir = ids;

if (plano === "painel") {
  const entrada = await api("/api/admin/sessao", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: process.env.ZAP_EMAIL, senha: process.env.ZAP_SENHA }),
  });
  const sessao = /dogmania_sessao=([^;]+)/.exec(entrada.headers.get("set-cookie") ?? "")[1];
  const csrf = (await entrada.json()).csrf_token;
  const escrever = async (caminho, corpo) =>
    (
      await api(caminho, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: `dogmania_sessao=${sessao}`, "X-CSRF-Token": csrf },
        body: JSON.stringify(corpo),
      })
    ).json();
  // O DELETE do contrato atinge só estes itens; os outros ids continuam válidos até o fim.
  const sufixo = Date.now().toString(36);
  const descartavel = await escrever("/api/admin/categorias", { nome: `ZAP excluir ${sufixo}` });
  const guarda = await escrever("/api/admin/categorias", { nome: `ZAP sub ${sufixo}` });
  const sub = await escrever(`/api/admin/categorias/${guarda.id}/subcategorias`, { nome: "ZAP excluir" });
  paraExcluir = { produto_id: ids.produto_id, categoria_id: descartavel.id, subcategoria_id: sub.id, guarda: guarda.id };
  yaml = yaml.replaceAll("__SESSAO__", sessao).replaceAll("__CSRF__", csrf);
  // Sair no meio invalidaria o resto; POST e DELETE de sessão são cobertos na varredura pública.
  delete contrato.paths["/api/admin/sessao"].post;
  delete contrato.paths["/api/admin/sessao"].delete;
  writeFileSync(join(pasta, "sessao.txt"), sessao);
}

const CORPOS = {
  ProdutoEntrada: {
    nome: "Produto ZAP",
    descricao: "Descrição",
    preco: "19.90",
    categoria_id: ids.categoria_id,
    imagem: { tipo: "url", url: "https://imagens.exemplo.test/zap.webp" },
    disponibilidade: "a_venda",
  },
  DisponibilidadeEntrada: { disponibilidade: "a_venda" },
  SubcategoriaEntrada: { nome: "Sub ZAP", ligadas_ids: [] },
  CategoriaEntrada: { nome: "Categoria ZAP" },
  LoginEntrada: { email: "ninguem@exemplo.test", senha: "senha-errada-zap" },
  RecuperacaoSenhaEntrada: { email: "ninguem@exemplo.test" },
};
for (const [caminho, operacoes] of Object.entries(contrato.paths)) {
  for (const [metodo, op] of Object.entries(operacoes)) {
    for (const p of op.parameters ?? []) {
      const fonte = metodo === "delete" ? paraExcluir : ids;
      let valor = p.name === "Idempotency-Key" ? "11111111-1111-4111-8111-111111111111" : fonte[p.name];
      if (metodo === "delete" && caminho.includes("{subcategoria_id}") && p.name === "categoria_id") valor = fonte.guarda ?? valor;
      if (p.in !== "query" && valor) {
        p.example = valor;
        p.schema = { type: "string", example: valor, default: valor };
      }
    }
    const json = op.requestBody?.content?.["application/json"];
    const nome = json?.schema?.$ref?.split("/").pop();
    if (nome && CORPOS[nome]) json.example = CORPOS[nome];
  }
}
writeFileSync(join(pasta, "openapi.json"), JSON.stringify(contrato));
writeFileSync(join(pasta, `${plano}.yaml`), yaml);
