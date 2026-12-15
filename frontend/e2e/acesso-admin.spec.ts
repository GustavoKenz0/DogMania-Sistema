import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

/**
 * F07 — acesso ao painel pela tela (caixa preta). A API é simulada por interceptação:
 * as regras do servidor já são cobertas por backend/tests/contract/test_api_sessao.py.
 */
const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-e2e",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};
const CREDENCIAIS = {
  codigo: "credenciais_invalidas",
  mensagem: "E-mail ou senha incorretos, ou conta sem acesso ao painel.",
  campos: [],
};

async function simularServidor(page: Page) {
  let logado = false;
  let csrfRecebido: string | null = null;
  await page.route("**/api/admin/sessao", async (rota) => {
    const pedido = rota.request();
    if (pedido.method() === "GET") {
      return logado
        ? rota.fulfill({ json: SESSAO })
        : rota.fulfill({ status: 401, json: { codigo: "nao_autenticado", mensagem: "Entre.", campos: [] } });
    }
    if (pedido.method() === "POST") {
      const corpo = pedido.postDataJSON() as { email: string; senha: string };
      if (corpo.senha !== "senha-da-loja-123") return rota.fulfill({ status: 401, json: CREDENCIAIS });
      logado = true;
      return rota.fulfill({ json: SESSAO });
    }
    csrfRecebido = await pedido.headerValue("x-csrf-token");
    logado = false;
    return rota.fulfill({ status: 204 });
  });
  return { csrf: () => csrfRecebido };
}

test.describe("F07: acesso ao painel", () => {
  test("login recusado, depois aceito, e sair", async ({ page }) => {
    const servidor = await simularServidor(page);
    await page.goto("/dogmania-painel");
    await expect(page.getByRole("heading", { name: "Entrar no painel" })).toBeVisible();

    await page.getByLabel("E-mail").fill("loja@dogmania.com.br");
    await page.getByLabel("Senha").fill("errada-errada-1");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("alert")).toContainText("E-mail ou senha incorretos");

    await page.getByLabel("Senha").fill("senha-da-loja-123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("heading", { name: "Painel da loja" })).toBeVisible();
    await expect(page.getByText("Conta da loja")).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: "Painel da loja" })).toBeVisible();

    await page.getByRole("button", { name: "Sair" }).click();
    await expect(page.getByRole("heading", { name: "Entrar no painel" })).toBeVisible();
    expect(servidor.csrf()).toBe("csrf-e2e");
  });

  test("endereço antigo /admin leva ao painel", async ({ page }) => {
    await simularServidor(page);
    await page.goto("/admin/produtos");
    await expect(page).toHaveURL(/\/dogmania-painel$/);
  });

  test("link de recuperação tira o token do endereço", async ({ page }) => {
    await page.route("**/api/admin/senha/redefinicao", (rota) => rota.fulfill({ status: 204 }));
    await page.goto("/dogmania-painel/redefinir-senha#token=abc123");
    await expect(page.getByRole("heading", { name: "Criar nova senha" })).toBeVisible();
    await expect(page).toHaveURL(/\/dogmania-painel\/redefinir-senha$/);
    await page.getByLabel("Nova senha", { exact: true }).fill("senha-nova-123");
    await page.getByLabel("Repita a nova senha").fill("senha-nova-123");
    await page.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(page.getByRole("status")).toContainText("Senha alterada");
  });

  for (const caminho of ["/dogmania-painel", "/dogmania-painel/recuperar-senha"]) {
    test(`sem violações WCAG A/AA em ${caminho}`, async ({ page }) => {
      await simularServidor(page);
      await page.goto(caminho);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const resultado = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(resultado.violations).toEqual([]);
    });
  }
});
