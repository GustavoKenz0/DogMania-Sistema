import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * F03 — gestão de categorias pela tela (caixa preta, Lote 1C). A API é simulada por
 * interceptação com um servidor mínimo em memória; as regras do servidor estão cobertas por
 * backend/tests/contract/test_api_categorias.py e pela integração SQL.
 */
const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-e2e",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

interface Sub {
  id: string;
  nome: string;
  ligadas_ids: string[];
  quantidade_produtos: number;
}
interface Cat {
  id: string;
  nome: string;
  ordem: number;
  quantidade_produtos: number;
  subcategorias: Sub[];
}

function taxonomia(): Cat[] {
  return [
    {
      id: "c1",
      nome: "Cães",
      ordem: 1,
      quantidade_produtos: 2,
      subcategorias: [
        { id: "s1", nome: "Ração", ligadas_ids: ["s3"], quantidade_produtos: 2 },
        { id: "s2", nome: "Beleza e Limpeza", ligadas_ids: [], quantidade_produtos: 0 },
      ],
    },
    {
      id: "c2",
      nome: "Rações",
      ordem: 2,
      quantidade_produtos: 0,
      subcategorias: [
        { id: "s3", nome: "Ração para cães", ligadas_ids: ["s1"], quantidade_produtos: 0 },
      ],
    },
    {
      id: "c3",
      nome: "Higiene",
      ordem: 3,
      quantidade_produtos: 0,
      subcategorias: [
        { id: "s4", nome: "Shampoos e Condicionadores", ligadas_ids: [], quantidade_produtos: 0 },
      ],
    },
  ];
}

async function simularServidor(page: Page) {
  const categorias = taxonomia();
  const csrfRecebidos: (string | null)[] = [];
  await page.route("**/api/admin/sessao", (rota) => rota.fulfill({ json: SESSAO }));
  await page.route("**/api/admin/categorias**", async (rota) => {
    const pedido = rota.request();
    const partes = new URL(pedido.url()).pathname.split("/").filter(Boolean).slice(3);
    const metodo = pedido.method();
    if (metodo === "GET") return rota.fulfill({ json: categorias });
    csrfRecebidos.push(await pedido.headerValue("x-csrf-token"));
    const corpo = (pedido.postData() ? pedido.postDataJSON() : {}) as {
      nome?: string;
      ligadas_ids?: string[];
    };
    if (metodo === "POST" && partes.length === 0) {
      const nova: Cat = {
        id: `c${categorias.length + 1}`,
        nome: corpo.nome ?? "",
        ordem: categorias.length + 1,
        quantidade_produtos: 0,
        subcategorias: [],
      };
      categorias.push(nova);
      return rota.fulfill({ status: 201, json: nova });
    }
    const categoria = categorias.find((c) => c.id === partes[0]);
    if (!categoria) {
      return rota.fulfill({
        status: 404,
        json: { codigo: "nao_encontrado", mensagem: "Não encontrado.", campos: [] },
      });
    }
    if (metodo === "PUT" && partes.length === 3) {
      const sub = categoria.subcategorias.find((s) => s.id === partes[2]);
      if (!sub)
        return rota.fulfill({
          status: 404,
          json: { codigo: "nao_encontrado", mensagem: "x", campos: [] },
        });
      const novas = corpo.ligadas_ids ?? [];
      for (const c of categorias) {
        for (const s of c.subcategorias) {
          s.ligadas_ids = s.ligadas_ids.filter((i) => i !== sub.id);
          if (novas.includes(s.id)) s.ligadas_ids.push(sub.id);
        }
      }
      sub.nome = corpo.nome ?? sub.nome;
      sub.ligadas_ids = [...novas];
      return rota.fulfill({ json: sub });
    }
    if (metodo === "DELETE" && partes.length === 1) {
      if (categoria.quantidade_produtos > 0) {
        return rota.fulfill({
          status: 409,
          json: { codigo: "categoria_com_produtos", mensagem: "Tem produtos.", campos: [] },
        });
      }
      categorias.splice(categorias.indexOf(categoria), 1);
      return rota.fulfill({ status: 204 });
    }
    return rota.fulfill({ status: 501, json: { codigo: "x", mensagem: "x", campos: [] } });
  });
  return { csrfRecebidos };
}

test.describe("F03: gestão de categorias no painel", () => {
  test("do painel principal à gestão, criar e excluir categoria", async ({ page }) => {
    const servidor = await simularServidor(page);
    await page.goto("/dogmania-painel");
    await page.getByRole("link", { name: "Categorias e subcategorias" }).click();
    await expect(
      page.getByRole("heading", { name: "Categorias e subcategorias", level: 1 }),
    ).toBeVisible();
    await expect(page.getByText("Também aparece em: Rações › Ração para cães")).toBeVisible();

    await page.getByLabel("Nome da nova categoria").fill("Répteis");
    await page.getByRole("button", { name: "Criar categoria" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: 'Categoria "Répteis" criada.' }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Répteis" })).toBeVisible();

    await page.getByRole("button", { name: "Excluir Répteis" }).click();
    await page.getByRole("button", { name: "Confirmar exclusão" }).click();
    await expect(page.getByRole("region", { name: "Répteis" })).toHaveCount(0);
    expect(servidor.csrfRecebidos.every((c) => c === "csrf-e2e")).toBe(true);
  });

  test("categoria com produtos informa quantos e não oferece excluir", async ({ page }) => {
    await simularServidor(page);
    await page.goto("/dogmania-painel/categorias");
    await page.getByRole("button", { name: "Excluir Cães" }).click();
    const aviso = page.getByRole("alertdialog");
    await expect(aviso).toContainText("2 produtos vinculados");
    await expect(aviso.getByRole("button", { name: "Confirmar exclusão" })).toHaveCount(0);
  });

  test("ligar uma subcategoria a várias outras (RN-12)", async ({ page }) => {
    await simularServidor(page);
    await page.goto("/dogmania-painel/categorias");
    await page.getByRole("button", { name: "Editar Shampoos e Condicionadores" }).click();
    await page.getByLabel("Cães › Beleza e Limpeza").check();
    await page.getByLabel("Cães › Ração", { exact: true }).check();
    await page.getByRole("button", { name: "Salvar subcategoria" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Subcategoria salva." })).toBeVisible();
    await expect(
      page.getByText("Também aparece em: Cães › Ração; Cães › Beleza e Limpeza"),
    ).toBeVisible();
  });

  test("sem violações de acessibilidade (WCAG AA)", async ({ page }) => {
    await simularServidor(page);
    await page.goto("/dogmania-painel/categorias");
    await expect(page.getByRole("region", { name: "Cães" })).toBeVisible();
    await page.getByRole("button", { name: "Editar Ração", exact: true }).click();
    const resultado = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(resultado.violations).toEqual([]);
  });
});
