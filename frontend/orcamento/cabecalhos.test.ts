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

  it("o navegador já conecta ao servidor das fotos, o mesmo que o backup copia", () => {
    const backup = readFileSync(join(raiz, ".github/workflows/backup.yml"), "utf8");
    const fotos = /URL_FOTOS: (https:\S+)/.exec(backup)?.[1];
    expect(fotos).toBeTruthy();
    expect(doSite.find((h) => h.key === "Link")?.value).toBe(`<${fotos}>; rel=preconnect`);
  });

  it("push não publica sozinho: publicação só com o ok do Kenzo", () => {
    expect(vercel.git.deploymentEnabled).toBe(false);
  });
});
