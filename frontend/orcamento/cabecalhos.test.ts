// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** ADR-012: o site sai pela Vercel ou pelo Caddy com os mesmos cabeçalhos de segurança. */
const raiz = join(process.cwd(), "..");
const caddy = readFileSync(join(raiz, "deploy/caddy/Caddyfile"), "utf8");
const vercel = JSON.parse(readFileSync(join(raiz, "vercel.json"), "utf8")) as {
  git: { deploymentEnabled: boolean };
  services: Record<"site" | "api", { headers: { source: string; headers: { key: string; value: string }[] }[] }>;
};
const de = (servico: "site" | "api") =>
  vercel.services[servico].headers.find((h) => h.source === "/(.*)")?.headers ?? [];
const doSite = de("site");

describe("cabeçalhos da Vercel iguais aos do Caddy", () => {
  it.each([
    "Strict-Transport-Security",
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Permissions-Policy",
    "Referrer-Policy",
    "Content-Security-Policy",
  ])("%s", (nome) => {
    const noCaddy = new RegExp(`^\\s*\\??${nome} "([^"]+)"`, "m").exec(caddy)?.[1];
    expect(noCaddy).toBeTruthy();
    expect(doSite.find((h) => h.key === nome)?.value).toBe(noCaddy);
  });

  it("a API recebe só os que ela não define: a CSP dela é mais estrita que a do site", () => {
    const daApi = de("api");
    expect(daApi.map((h) => h.key).sort()).toEqual(["Permissions-Policy", "Strict-Transport-Security"]);
    for (const { key, value } of daApi) expect(doSite.find((h) => h.key === key)?.value).toBe(value);
  });

  it("o painel pede aos buscadores para não aparecer; a loja continua listada", () => {
    const regras = vercel.services.site.headers.filter((h) => h.headers.some((c) => c.key === "X-Robots-Tag"));
    expect(regras.map((r) => r.source).sort()).toEqual(["/admin/:resto*", "/dogmania-painel/:resto*"]);
    for (const { headers } of regras) expect(headers).toEqual([{ key: "X-Robots-Tag", value: "noindex, nofollow" }]);
    expect(caddy).toContain("@painel path /dogmania-painel /dogmania-painel/* /admin /admin/*");
    expect(caddy).toContain('header @painel X-Robots-Tag "noindex, nofollow"');
  });

  it("push não publica sozinho: publicação só com o ok do Kenzo", () => {
    expect(vercel.git.deploymentEnabled).toBe(false);
  });
});
