/**
 * Medição de desempenho do frontend (RNF-05, RNF-06, RNF-07). Uso, depois de `npm run build`:
 *
 *   node scripts/medir-desempenho.mjs [--rodadas 20] [--navegador chrome|edge|brave] [--saida arquivo.json] [--dist pasta]
 *     [--paginas inicio,catalogo] (só o carregamento dessas páginas, sem as interações)
 *
 * O que faz, sempre igual, para a linha de base ser reproduzível:
 * - Serve dist/ com um servidor estático próprio que imita o Caddy de produção (gzip, fallback do SPA,
 *   cache imutável em /assets). Cada rodada abre um contexto novo: cache frio, como a primeira visita.
 * - Limita rede e CPU pelo protocolo do DevTools (perfis em PERFIS) no navegador instalado.
 * - Simula a API por interceptação, com resposta imediata (atraso 0, ajustável com --atraso-api).
 *   Assim o número mede só o frontend; o tempo do backend real soma por cima (ver o relatório).
 * - Carregamento: TTFB, FCP, LCP, CLS, tarefas longas e "utilizável" = maior entre o conteúdo principal
 *   na tela, o LCP e o fim da última tarefa longa iniciada antes disso (tela vazia não conta).
 * - Interações: tempo do evento do usuário (event.timeStamp) até o quadro em que o resultado aparece.
 */
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { gzipSync, brotliCompressSync } from "node:zlib";
import { chromium } from "@playwright/test";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pares, arg, i, todos) => {
    if (arg.startsWith("--")) pares.push([arg.slice(2), todos[i + 1]]);
    return pares;
  }, []),
);
const RODADAS = Number(args.rodadas ?? 20);
const ATRASO_API = Number(args["atraso-api"] ?? 0);
const NAVEGADOR = args.navegador ?? "chrome";
const EXECUTAVEIS = {
  edge: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  chrome: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  brave: "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
};
const DIST = resolve(args.dist ?? "dist");
const PORTA = 4199;
const BASE = `http://127.0.0.1:${PORTA}`;

/**
 * Perfis de rede e CPU. Os números são os presets do Lighthouse: "móvel" = 4G lento
 * (150 ms de RTT, 1,6 Mbit/s, CPU 4× mais lenta); "doméstica" = banda larga comum (40 ms, 10 Mbit/s).
 */
const PERFIS = {
  movel: {
    nome: "Celular, 4G lento",
    viewport: { width: 412, height: 823 },
    movel: true,
    rede: { latency: 150, downloadThroughput: (1638.4 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },
    cpu: 4,
  },
  domestica: {
    nome: "Computador, banda larga",
    viewport: { width: 1350, height: 940 },
    movel: false,
    rede: { latency: 40, downloadThroughput: (10240 * 1024) / 8, uploadThroughput: (10240 * 1024) / 8 },
    cpu: 1,
  },
};

// ---------- servidor estático (imita deploy/caddy/Caddyfile) ----------
const TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ico": "image/x-icon",
};
const COMPRIMIR = new Set([".html", ".js", ".css", ".svg"]);
const extras = new Map(); // caminho -> Buffer (imagem de produto gerada para a medição)

function servir(req, res) {
  const caminho = decodeURIComponent(new URL(req.url, BASE).pathname);
  if (extras.has(caminho)) {
    res.writeHead(200, { "content-type": "image/webp", "cache-control": "public, max-age=604800" });
    return res.end(extras.get(caminho));
  }
  let arquivo = join(DIST, caminho);
  if (!arquivo.startsWith(DIST) || !existsSync(arquivo) || statSync(arquivo).isDirectory()) {
    arquivo = join(DIST, "index.html");
  }
  const ext = extname(arquivo);
  const cabecalhos = { "content-type": TIPOS[ext] ?? "application/octet-stream" };
  if (caminho.startsWith("/assets/")) cabecalhos["cache-control"] = "public, max-age=31536000, immutable";
  if (COMPRIMIR.has(ext) && /gzip/.test(req.headers["accept-encoding"] ?? "")) {
    cabecalhos["content-encoding"] = "gzip";
    res.writeHead(200, cabecalhos);
    return res.end(gzipSync(readFileSync(arquivo)));
  }
  res.writeHead(200, cabecalhos);
  createReadStream(arquivo).pipe(res);
}

// ---------- API simulada (contrato docs/api/openapi-v0.json) ----------
const CAES = "11111111-1111-4111-8111-111111111111";
const GATOS = "22222222-2222-4222-8222-222222222222";
const RACAO = "33333333-3333-4333-8333-333333333333";
const PRODUTO_ID = "00000000-0000-4000-8000-000000000001";
const IMAGEM_PRODUTO = "/imagens/medicao/produto.webp";
const LOJA = {
  nome: "Dogmania Pet Shop",
  endereco: "Av. Humaitá, 299 — Maringá/PR",
  cidade: "Maringá",
  uf: "PR",
  cep: "87014-200",
  telefones: ["(44) 3225-0871"],
  whatsapp: "554499865542",
  link_whatsapp: "https://wa.me/554499865542",
  instagram: "dogmaniamaringa",
  link_instagram: "https://www.instagram.com/dogmaniamaringa/",
  horarios: [{ dia: "Segunda a sexta", abre: "08:30", fecha: "19:00" }],
  observacao_horarios: "Domingo: fechado.",
};
const CATEGORIAS = [
  { id: CAES, nome: "Cães", subcategorias: [{ id: RACAO, nome: "Ração", ligadas_ids: [] }] },
  { id: GATOS, nome: "Gatos", subcategorias: [] },
  { id: "44444444-4444-4444-8444-444444444444", nome: "Pássaros", subcategorias: [] },
  { id: "55555555-5555-4555-8555-555555555555", nome: "Peixes", subcategorias: [] },
];
const CATEGORIAS_ADMIN = CATEGORIAS.map((c, i) => ({
  ...c,
  ordem: i + 1,
  quantidade_produtos: 250,
  subcategorias: c.subcategorias.map((s) => ({ ...s, quantidade_produtos: 100 })),
}));
const SESSAO = {
  conta_id: PRODUTO_ID,
  papel: "ADMIN",
  csrf_token: "csrf-medicao",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

function produto(n, rotulo = "Produto") {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    nome: `${rotulo} ${n}`,
    preco: `${(n % 90) + 10}.90`,
    selo: n % 7 === 0 ? "Promoção" : null,
    imagem_url: IMAGEM_PRODUTO,
    categoria: { id: CAES, nome: "Cães" },
    subcategoria: null,
  };
}
function produtoAdmin(n, extra = {}) {
  return {
    ...produto(n),
    subcategoria_legada: null,
    imagem_url: "https://cdn.exemplo.com/produto.webp",
    imagem: { tipo: "url", url: "https://cdn.exemplo.com/produto.webp" },
    descricao: "Descrição do produto para medição.",
    disponibilidade: "a_venda",
    criado_em: "2026-12-10T10:00:00Z",
    atualizado_em: "2026-12-10T10:00:00Z",
    ...extra,
  };
}

/** Cada resposta da lista leva um marcador (r<n>) no nome, para saber quando o resultado novo apareceu. */
async function simularApi(page, contador) {
  const esperar = () => (ATRASO_API ? new Promise((r) => setTimeout(r, ATRASO_API)) : null);
  const json = async (rota, corpo, status = 200) => {
    await esperar();
    return rota.fulfill({ status, json: corpo });
  };
  await page.route("**/api/loja", (r) => json(r, LOJA));
  await page.route("**/api/categorias", (r) => json(r, CATEGORIAS));
  await page.route("**/api/destaques", (r) => json(r, [1, 2, 3, 4].map((n) => produto(n))));
  await page.route("**/api/produtos?*", (r) => {
    contador.lista += 1;
    const pagina = Number(new URL(r.request().url()).searchParams.get("pagina") ?? "1");
    const itens = Array.from({ length: 24 }, (_, i) => produto((pagina - 1) * 24 + i + 1, `Item r${contador.lista}`));
    return json(r, { itens, total: 1000, pagina, tamanho: 24, total_paginas: 42 });
  });
  await page.route(/\/api\/produtos\/[^/?]+$/, (r) =>
    json(r, { ...produto(1), descricao: "Ração completa para cães adultos de porte médio. ".repeat(4) }),
  );
  await page.route(/\/api\/produtos\/[^/]+\/relacionados$/, (r) => json(r, [2, 3, 4, 5].map((n) => produto(n))));
  await page.route("**/api/admin/sessao", (r) =>
    contador.sessao ? json(r, SESSAO) : json(r, { codigo: "nao_autenticado", mensagem: "Entre.", campos: [] }, 401),
  );
  await page.route("**/api/admin/categorias", (r) => json(r, CATEGORIAS_ADMIN));
  await page.route("https://cdn.exemplo.com/**", (r) => r.fulfill({ contentType: "image/webp", body: extras.get(IMAGEM_PRODUTO) }));
  await page.route("**/api/admin/produtos**", async (r) => {
    const pedido = r.request();
    const url = new URL(pedido.url());
    const partes = url.pathname.split("/").filter(Boolean).slice(3);
    if (pedido.method() === "GET" && partes.length === 0) {
      const itens = Array.from({ length: 24 }, (_, i) => produtoAdmin(i + 1));
      return json(r, {
        itens,
        total: 1000,
        pagina: 1,
        tamanho: 24,
        total_paginas: 42,
        contagem: { todos: 1000, a_venda: 900, sem_estoque: 100, promocao: 140 },
      });
    }
    if (pedido.method() === "GET") return json(r, produtoAdmin(1));
    if (partes[1] === "disponibilidade") {
      return json(r, produtoAdmin(1, pedido.postDataJSON()));
    }
    const corpo = pedido.postDataJSON();
    return json(
      r,
      produtoAdmin(1, { ...corpo, categoria: { id: corpo.categoria_id, nome: "Cães" }, categoria_id: undefined }),
      pedido.method() === "POST" ? 201 : 200,
    );
  });
}

// ---------- coleta dentro da página ----------
const COLETA = `
window.__m = { lcp: 0, cls: 0, lt: [], pronto: null, t0: null, t1: null };
new PerformanceObserver((l) => { for (const e of l.getEntries()) __m.lcp = e.startTime; })
  .observe({ type: "largest-contentful-paint", buffered: true });
new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) __m.cls += e.value; })
  .observe({ type: "layout-shift", buffered: true });
new PerformanceObserver((l) => { for (const e of l.getEntries()) __m.lt.push([e.startTime, e.duration]); })
  .observe({ type: "longtask", buffered: true });
for (const tipo of ["click", "change", "submit"]) {
  document.addEventListener(tipo, (e) => { if (__m.armado) { __m.t0 = e.timeStamp; __m.armado = false; } }, true);
}
window.__esperar = (condicao, chave) => {
  const f = (agora) => {
    let ok = false;
    try { ok = Boolean(condicao()); } catch { ok = false; }
    if (ok) { __m[chave] = typeof agora === "number" ? agora : performance.now(); return; }
    requestAnimationFrame(f);
  };
  f();
};
`;

/** Conteúdo principal de cada página: a medida não conta tela vazia nem esqueleto de carregamento. */
const PAGINAS = [
  {
    id: "inicio",
    nome: "Página inicial",
    caminho: "/",
    pronto: `(() => { const i = document.querySelector(".carrossel__banner:not([hidden]) img");
      return i && i.complete && i.naturalWidth > 0 && document.querySelector("h1")
        && document.querySelectorAll(".cartao-destaque").length > 0; })()`,
  },
  {
    id: "catalogo",
    nome: "Catálogo",
    caminho: "/catalogo",
    pronto: `document.querySelectorAll("main article").length >= 24 && document.querySelector("#busca-catalogo")`,
  },
  {
    id: "produto",
    nome: "Produto",
    caminho: `/produto/${PRODUTO_ID}`,
    pronto: `document.querySelector("h1")?.textContent === "Produto 1"
      && document.querySelector('main a[href^="https://wa.me"]')`,
  },
  {
    id: "painel-login",
    nome: "Painel: entrada (sem sessão)",
    caminho: "/dogmania-painel",
    pronto: `document.querySelector("input[type=password]")
      && [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Entrar")`,
  },
  {
    id: "painel-lista",
    nome: "Painel: lista de produtos (com sessão)",
    caminho: "/dogmania-painel",
    sessao: true,
    pronto: `document.querySelectorAll('ul[aria-label="Produtos"] > li').length >= 24`,
  },
];

async function abrir(navegador, perfil) {
  const contexto = await navegador.newContext({
    viewport: perfil.viewport,
    isMobile: perfil.movel,
    hasTouch: perfil.movel,
    deviceScaleFactor: perfil.movel ? 2.625 : 1,
    locale: "pt-BR",
  });
  const page = await contexto.newPage();
  const cdp = await contexto.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, ...perfil.rede });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: perfil.cpu });
  await page.addInitScript(COLETA);
  return { contexto, page };
}

async function medirCarga(navegador, perfil, pagina) {
  const contador = { lista: 0, sessao: Boolean(pagina.sessao) };
  const { contexto, page } = await abrir(navegador, perfil);
  try {
    await simularApi(page, contador);
    await page.goto(BASE + pagina.caminho, { waitUntil: "commit" });
    await page.evaluate(`__esperar(() => ${pagina.pronto}, "pronto")`);
    await page.waitForFunction("window.__m && window.__m.pronto !== null", null, { timeout: 60000 });
    // Deixa o LCP e as tarefas longas que estejam em curso fecharem.
    await page.waitForTimeout(1500);
    const m = await page.evaluate(`(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const fcp = performance.getEntriesByName("first-contentful-paint")[0];
      const base = Math.max(__m.pronto, __m.lcp);
      const fimTarefas = __m.lt.filter(([ini]) => ini < base).reduce((f, [ini, d]) => Math.max(f, ini + d), 0);
      const transferido = performance.getEntriesByType("resource").reduce((s, r) => s + r.transferSize, nav.transferSize);
      return {
        ttfb: nav.responseStart, fcp: fcp ? fcp.startTime : null, lcp: __m.lcp, cls: __m.cls,
        pronto: __m.pronto, utilizavel: Math.max(base, fimTarefas),
        tbt: __m.lt.filter(([ini]) => ini < base).reduce((s, [, d]) => s + Math.max(0, d - 50), 0),
        transferidoKB: transferido / 1024,
      };
    })()`);
    return m;
  } finally {
    await contexto.close();
  }
}

/** Arma a coleta, faz a ação e espera o resultado aparecer na tela. Devolve ms do evento ao quadro. */
async function interagir(page, acao, condicao) {
  await page.evaluate(`__m.t0 = null; __m.t1 = null; __m.armado = true;`);
  await acao();
  await page.evaluate(`__esperar(() => ${condicao}, "t1")`);
  await page.waitForFunction("__m.t1 !== null && __m.t0 !== null", null, { timeout: 30000 });
  return page.evaluate("__m.t1 - __m.t0");
}

async function medirCatalogo(navegador, perfil) {
  const contador = { lista: 0, sessao: false };
  const { contexto, page } = await abrir(navegador, perfil);
  const r = {};
  try {
    await simularApi(page, contador);
    await page.goto(`${BASE}/catalogo`);
    await page.locator("main article").nth(23).waitFor();
    const proximo = () => `document.querySelector("main article")?.textContent.includes("Item r${contador.lista + 1} ")`;
    let cond = proximo();
    await page.locator("#busca-catalogo").fill("ração");
    r.busca = await interagir(page, () => page.locator(".catalogo__buscar").click(), cond);
    cond = proximo();
    r.categoria = await interagir(page, () => page.getByRole("combobox", { name: "Categoria", exact: true }).selectOption(CAES), cond);
    cond = proximo();
    r.subcategoria = await interagir(page, () => page.getByRole("combobox", { name: "Subcategoria" }).selectOption(RACAO), cond);
    cond = proximo();
    r.promocoes = await interagir(page, () => page.getByLabel("Só promoções").click(), cond);
    cond = proximo();
    r.ordenacao = await interagir(page, () => page.getByRole("combobox", { name: "Ordenar por" }).selectOption("menor_preco"), cond);
    cond = proximo();
    r.paginacao = await interagir(page, () => page.getByRole("link", { name: "Próxima página" }).click(), cond);
    return r;
  } finally {
    await contexto.close();
  }
}

async function medirAdmin(navegador, perfil) {
  const contador = { lista: 0, sessao: true };
  const { contexto, page } = await abrir(navegador, perfil);
  const r = {};
  const texto = (t) => `document.body.textContent.includes(${JSON.stringify(t)})`;
  try {
    await simularApi(page, contador);
    await page.goto(`${BASE}/dogmania-painel`);
    await page.locator('ul[aria-label="Produtos"] > li').nth(23).waitFor();
    r.estoque = await interagir(
      page,
      () => page.getByRole("switch", { name: "Em estoque: Produto 1", exact: true }).click(),
      texto("Produto 1 agora está"),
    );

    await page.goto(`${BASE}/dogmania-painel/produtos/novo`);
    await page.getByLabel("Nome do produto").fill("Coleira Azul");
    await page.getByLabel("Descrição").fill("Coleira de nylon para cães médios.");
    await page.getByLabel("Preço (R$)").fill("49,90");
    await page.getByLabel("Categoria", { exact: true }).selectOption({ label: "Cães" });
    await page.getByLabel("Usar endereço (HTTPS)").check();
    await page.getByLabel("Endereço da imagem (HTTPS)").fill("https://cdn.exemplo.com/coleira.webp");
    await page.getByAltText("Prévia da imagem do produto").waitFor();
    r.cadastro = await interagir(
      page,
      () => page.getByRole("button", { name: "Cadastrar produto" }).click(),
      texto('"Coleira Azul" cadastrado.'),
    );

    await page.goto(`${BASE}/dogmania-painel/produtos/${PRODUTO_ID}/editar`);
    const preco = page.getByLabel("Preço (R$)");
    await preco.waitFor();
    await preco.fill("59,90");
    r.edicao = await interagir(
      page,
      () => page.getByRole("button", { name: "Salvar alterações" }).click(),
      texto("salvas."),
    );
    return r;
  } finally {
    await contexto.close();
  }
}

// ---------- tamanhos ----------
function tamanhos() {
  const kb = (n) => Math.round((n / 1024) * 10) / 10;
  const arquivos = [];
  for (const pasta of ["assets", "banners", "marca"]) {
    const dir = join(DIST, pasta);
    if (!existsSync(dir)) continue;
    for (const nome of readdirSync(dir)) {
      if (!/\.(js|css|jpg|webp|avif|png)$/.test(nome)) continue;
      const corpo = readFileSync(join(dir, nome));
      const texto = /\.(js|css)$/.test(nome);
      arquivos.push({
        arquivo: `${pasta}/${nome}`,
        kb: kb(corpo.length),
        gzipKB: texto ? kb(gzipSync(corpo, { level: 9 }).length) : null,
        brotliKB: texto ? kb(brotliCompressSync(corpo).length) : null,
      });
    }
  }
  return arquivos;
}

// ---------- estatística ----------
function resumo(valores) {
  const v = valores.filter((x) => typeof x === "number").sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (p) => v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)];
  return { n: v.length, mediana: pos(0.5), p95: pos(0.95), max: v[v.length - 1] };
}

async function gerarImagemProduto(navegador) {
  // Imagem de produto típica: 800 × 800 em WebP, como o servidor reprocessa os envios (F13).
  const contexto = await navegador.newContext();
  const page = await contexto.newPage();
  // Fonte: a foto do banner 2 (JPG original até 18/12/2026; depois, a versão WebP de 2000 px).
  const fonte = existsSync(join(DIST, "banners/banner-2.jpg")) ? "banner-2.jpg" : "banner-2-2000.webp";
  await page.goto(`${BASE}/banners/${fonte}`);
  const dados = await page.evaluate(`(async () => {
    const img = document.querySelector("img"); await img.decode();
    const c = document.createElement("canvas"); c.width = 800; c.height = 800;
    c.getContext("2d").drawImage(img, 500, 0, 1000, 1000, 0, 0, 800, 800);
    return c.toDataURL("image/webp", 0.8);
  })()`);
  extras.set(IMAGEM_PRODUTO, Buffer.from(dados.split(",")[1], "base64"));
  await contexto.close();
}

async function principal() {
  if (!existsSync(join(DIST, "index.html"))) throw new Error("Rode npm run build antes.");
  const servidor = createServer(servir).listen(PORTA, "127.0.0.1");
  const navegador = await chromium.launch({ executablePath: EXECUTAVEIS[NAVEGADOR] });
  const resultado = {
    data: new Date().toISOString(),
    navegador: `${NAVEGADOR} ${navegador.version()}`,
    rodadas: RODADAS,
    atrasoApiMs: ATRASO_API,
    perfis: PERFIS,
    tamanhos: tamanhos(),
    carga: {},
    catalogo: {},
    admin: {},
  };
  try {
    await gerarImagemProduto(navegador);
    resultado.imagemProdutoKB = Math.round(extras.get(IMAGEM_PRODUTO).length / 102.4) / 10;
    for (const [idPerfil, perfil] of Object.entries(PERFIS)) {
      for (const pagina of PAGINAS.filter((p) => !args.paginas || args.paginas.split(",").includes(p.id))) {
        const amostras = [];
        for (let i = 0; i < RODADAS; i++) amostras.push(await medirCarga(navegador, perfil, pagina));
        const chave = `${idPerfil}/${pagina.id}`;
        resultado.carga[chave] = Object.fromEntries(
          Object.keys(amostras[0]).map((k) => [k, resumo(amostras.map((a) => a[k]))]),
        );
        const u = resultado.carga[chave].utilizavel;
        console.log(`${chave}: utilizável p95 ${u.p95.toFixed(0)} ms (mediana ${u.mediana.toFixed(0)})`);
      }
      if (args.paginas) continue; // medição parcial: só carregamento das páginas pedidas
      for (const [nome, medir, destino] of [
        ["catálogo", medirCatalogo, resultado.catalogo],
        ["painel", medirAdmin, resultado.admin],
      ]) {
        const amostras = [];
        for (let i = 0; i < RODADAS; i++) amostras.push(await medir(navegador, perfil));
        destino[idPerfil] = Object.fromEntries(
          Object.keys(amostras[0]).map((k) => [k, resumo(amostras.map((a) => a[k]))]),
        );
        console.log(`${idPerfil}/${nome}:`, JSON.stringify(Object.fromEntries(
          Object.entries(destino[idPerfil]).map(([k, v]) => [k, Math.round(v.p95)]),
        )));
      }
    }
  } finally {
    await navegador.close();
    servidor.close();
  }
  const saida = args.saida ?? "desempenho.json";
  writeFileSync(saida, JSON.stringify(resultado, null, 2));
  console.log(`Resultado em ${saida}`);
}

principal().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
