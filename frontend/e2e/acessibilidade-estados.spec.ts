import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page, Route } from "@playwright/test";

/**
 * Auditoria de acessibilidade por estado de tela (18/12/2026). Os outros arquivos E2E cobrem o
 * sucesso de cada tela; aqui cada página pública e administrativa passa também por carregando,
 * vazio, falha e indisponível, com axe em WCAG 2.2 A/AA. No computador, a mesma página é
 * conferida em 320 px de largura (reflow, SC 1.4.10), com foco visível em cada parada do Tab
 * (SC 2.4.7) e sem animação com prefers-reduced-motion (SC 2.3.3). axe limpo não prova
 * conformidade: leitor de tela e contraste em estados de hover ficam para a revisão manual.
 */
type Estado = "carregando" | "vazio" | "falha" | "indisponivel";
const ESTADOS: Estado[] = ["carregando", "vazio", "falha", "indisponivel"];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const ID = "00000000-0000-4000-8000-000000000001";
const SESSAO = {
  conta_id: ID,
  papel: "ADMIN",
  csrf_token: "csrf-e2e",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};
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
const PAGINA_VAZIA = { itens: [], total: 0, pagina: 1, tamanho: 24, total_paginas: 0 };

/** Corpo "vazio" válido de cada leitura; o resto do contrato responde 404. */
function vazio(caminho: string): { status: number; json: unknown } {
  if (caminho === "/api/loja") return { status: 200, json: LOJA };
  if (caminho === "/api/categorias" || caminho === "/api/destaques") return { status: 200, json: [] };
  if (caminho === "/api/produtos") return { status: 200, json: PAGINA_VAZIA };
  if (caminho === "/api/admin/produtos") {
    return {
      status: 200,
      json: { ...PAGINA_VAZIA, contagem: { todos: 0, a_venda: 0, sem_estoque: 0, promocao: 0 } },
    };
  }
  if (caminho === "/api/admin/categorias") return { status: 200, json: [] };
  if (caminho === "/api/admin/auditoria") return { status: 200, json: PAGINA_VAZIA };
  if (caminho === "/api/admin/alertas") {
    return {
      status: 200,
      json: { estado: "nao_configurado", eventos: [], verificado_em: null, eventos_ignorados: 0 },
    };
  }
  return { status: 404, json: { codigo: "nao_encontrado", mensagem: "Não encontrado.", campos: [] } };
}

async function simular(page: Page, estado: Estado, comSessao: boolean) {
  await page.route("**/api/**", async (rota: Route) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho === "/api/admin/sessao") {
      return comSessao
        ? rota.fulfill({ json: SESSAO })
        : rota.fulfill({
            status: 401,
            json: { codigo: "nao_autenticado", mensagem: "Entre.", campos: [] },
          });
    }
    // Dados da loja sempre chegam: o estado testado é o do conteúdo da página.
    if (caminho === "/api/loja" && estado !== "vazio") return rota.fulfill({ json: LOJA });
    if (estado === "carregando") return; // nunca responde
    if (estado === "falha") {
      return rota.fulfill({ status: 500, json: { codigo: "erro", mensagem: "Falhou.", campos: [] } });
    }
    if (estado === "indisponivel") {
      return rota.fulfill({
        status: 503,
        json: { codigo: "servico_indisponivel", mensagem: "Fora do ar.", campos: [] },
      });
    }
    return rota.fulfill(vazio(caminho));
  });
}

interface Pagina {
  nome: string;
  caminho: string;
  sessao: boolean;
}
const PAGINAS: Pagina[] = [
  { nome: "home", caminho: "/", sessao: false },
  { nome: "catálogo", caminho: "/catalogo", sessao: false },
  { nome: "produto", caminho: `/produto/${ID}`, sessao: false },
  { nome: "política de privacidade", caminho: "/politica-de-privacidade", sessao: false },
  { nome: "página não encontrada", caminho: "/nao-existe", sessao: false },
  { nome: "login do painel", caminho: "/dogmania-painel", sessao: false },
  { nome: "recuperar senha", caminho: "/dogmania-painel/recuperar-senha", sessao: false },
  { nome: "painel (lista de produtos)", caminho: "/dogmania-painel", sessao: true },
  { nome: "novo produto", caminho: "/dogmania-painel/produtos/novo", sessao: true },
  { nome: "editar produto", caminho: `/dogmania-painel/produtos/${ID}/editar`, sessao: true },
  { nome: "categorias", caminho: "/dogmania-painel/categorias", sessao: true },
  { nome: "histórico", caminho: "/dogmania-painel/historico", sessao: true },
  { nome: "alertas", caminho: "/dogmania-painel/alertas", sessao: true },
];

async function abrir(page: Page, pagina: Pagina, estado: Estado) {
  await simular(page, estado, pagina.sessao);
  await page.goto(pagina.caminho);
  await expect(page.locator("#raiz > *").first()).toBeVisible();
  // Espera o estado assentar: carregando fica pendente; os outros terminam de pedir.
  if (estado === "carregando") await page.waitForTimeout(400);
  else await page.waitForLoadState("networkidle");
}

function resumo(violacoes: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"]) {
  return violacoes.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

for (const pagina of PAGINAS) {
  test.describe(`acessibilidade por estado: ${pagina.nome}`, () => {
    for (const estado of ESTADOS) {
      test(`axe WCAG 2.2 A/AA sem violações (${estado})`, async ({ page }) => {
        await abrir(page, pagina, estado);
        const resultado = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        expect(resumo(resultado.violations)).toEqual([]);
      });
    }

    test("reflow em 320 px, foco visível no Tab e movimento reduzido (vazio)", async ({
      page,
    }, info) => {
      test.skip(info.project.name !== "computador", "teclado e reflow conferidos no computador");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await abrir(page, pagina, "vazio");

      // SC 2.3.3 / preferência do usuário: nada se movendo depois de carregar.
      // Scripts como texto: o tsconfig dos E2E não carrega os tipos do DOM.
      const animando = await page.evaluate<string[]>(`
        document.getAnimations()
          .filter((a) => a.playState === "running")
          .map((a) => {
            const alvo = a.effect && a.effect.target;
            const duracao = Number(a.effect ? a.effect.getComputedTiming().duration : 0);
            return duracao > 10 ? (alvo ? alvo.tagName + "." + alvo.className : "?") + " " + duracao + "ms" : null;
          })
          .filter(Boolean)
      `);
      expect(animando, "animações rodando com prefers-reduced-motion").toEqual([]);

      // SC 2.4.7: cada parada do Tab tem indicador visível (outline ou sombra), nela ou na caixa em volta
      // (busca, chave de promoções). A caixa só vale se mudar de aparência quando o campo perde o foco.
      const semIndicador: string[] = [];
      const visitados = new Set<string>();
      for (let i = 0; i < 40; i += 1) {
        await page.keyboard.press("Tab");
        const foco = await page.evaluate<{ id: string; visivel: boolean } | null>(`(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const estilo = getComputedStyle(el);
          const contorno = estilo.outlineStyle !== "none" && parseFloat(estilo.outlineWidth) > 0;
          const sombra = estilo.boxShadow !== "none";
          const caixaMuda = () => {
            const caixas = [el.parentElement, el.parentElement && el.parentElement.parentElement].filter(Boolean);
            const aparencia = () => caixas.map((caixa) => {
              const c = getComputedStyle(caixa);
              const contornoVisivel = c.outlineStyle !== "none" && c.outlineColor !== "rgba(0, 0, 0, 0)";
              return [c.boxShadow, contornoVisivel ? c.outlineColor : "sem contorno"].join();
            }).join(" / ");
            const comFoco = aparencia();
            el.blur();
            const semFoco = aparencia();
            el.focus();
            return comFoco !== semFoco;
          };
          const rotulo = (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40);
          return { id: el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + "[" + rotulo + "]", visivel: contorno || sombra || caixaMuda() };
        })()`);
        if (!foco || visitados.has(foco.id)) break;
        visitados.add(foco.id);
        if (!foco.visivel) semIndicador.push(foco.id);
      }
      expect(semIndicador, "paradas do Tab sem indicador de foco").toEqual([]);

      // SC 1.4.10: em 320 px CSS não há rolagem horizontal.
      await page.setViewportSize({ width: 320, height: 640 });
      await page.waitForTimeout(150);
      const excesso = await page.evaluate<number>(
        "document.documentElement.scrollWidth - document.documentElement.clientWidth",
      );
      expect(excesso, "rolagem horizontal em 320 px").toBeLessThanOrEqual(1);
    });
  });
}

test.describe("foco não fica escondido sob o cabeçalho fixo (SC 2.4.11)", () => {
  test("Shift+Tab subindo pelo catálogo mantém o foco abaixo do cabeçalho", async ({ page }, info) => {
    test.skip(info.project.name !== "computador", "cabeçalho fixo só a partir de 1024 px");
    const itens = Array.from({ length: 24 }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i + 10).padStart(12, "0")}`,
      nome: `Produto ${i + 1}`,
      preco: "19.90",
      selo: null,
      imagem_url: "/imagens/teste/p.webp",
      categoria: { id: ID, nome: "Cães" },
      subcategoria: null,
    }));
    await page.route("**/api/**", (rota) => {
      const caminho = new URL(rota.request().url()).pathname;
      if (caminho === "/api/loja") return rota.fulfill({ json: LOJA });
      if (caminho === "/api/produtos") {
        return rota.fulfill({ json: { itens, total: 24, pagina: 1, tamanho: 24, total_paginas: 1 } });
      }
      return rota.fulfill({ json: [] });
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/catalogo");
    await expect(page.getByText("Produto 24", { exact: true })).toBeVisible();
    // Do rodapé para cima: o navegador rola só o necessário para mostrar o foco.
    await page.getByRole("link", { name: "Política de privacidade" }).last().focus();
    const escondidos: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      await page.keyboard.press("Shift+Tab");
      const r = await page.evaluate<{ nome: string; topo: number; fundo: number; base: number } | null>(`(() => {
        const el = document.activeElement;
        const cab = document.querySelector(".cabecalho");
        if (!el || !cab || cab.contains(el)) return null;
        const a = el.getBoundingClientRect();
        return { nome: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 40), topo: a.top, fundo: a.bottom, base: cab.getBoundingClientRect().bottom };
      })()`);
      if (!r) break;
      // Inteiramente coberto: a parte de baixo do elemento não passa da base do cabeçalho.
      if (r.fundo <= r.base) escondidos.push(`${r.nome} (topo ${Math.round(r.topo)}, cabeçalho até ${Math.round(r.base)})`);
    }
    expect(escondidos).toEqual([]);
  });
});
