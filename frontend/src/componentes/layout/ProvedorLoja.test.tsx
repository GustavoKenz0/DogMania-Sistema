import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LOJA, erro, json, simularApi } from "../../testes/apiPublicaSimulada";
import { ProvedorLoja, useDadosLoja, useRecursoLoja } from "./ProvedorLoja";

/** Dois consumidores independentes, como o cabeçalho e o rodapé. */
function Consumidor({ nome }: { nome: string }) {
  const { estado, recarregar } = useRecursoLoja();
  return (
    <section aria-label={nome}>
      <p>{`${nome}: ${estado.tipo === "sucesso" ? estado.dados.nome : estado.tipo}`}</p>
      <button type="button" onClick={recarregar}>
        {`Tentar de novo (${nome})`}
      </button>
    </section>
  );
}

function SoDados() {
  const loja = useDadosLoja();
  return <p>{`Atalho: ${loja ? loja.whatsapp : "sem dados"}`}</p>;
}

function abrir() {
  return render(
    <ProvedorLoja>
      <Consumidor nome="Cabeçalho" />
      <Consumidor nome="Rodapé" />
      <SoDados />
    </ProvedorLoja>,
  );
}

describe("dados da loja compartilhados (GET /api/loja, RN-35)", () => {
  it("todos os consumidores usam uma única solicitação", async () => {
    const api = simularApi({ "GET /api/loja": () => json(200, LOJA) });
    abrir();
    expect(screen.getByText("Cabeçalho: carregando")).toBeInTheDocument();
    expect(screen.getByText("Rodapé: carregando")).toBeInTheDocument();
    expect(await screen.findByText(`Cabeçalho: ${LOJA.nome}`)).toBeInTheDocument();
    expect(screen.getByText(`Rodapé: ${LOJA.nome}`)).toBeInTheDocument();
    expect(screen.getByText(`Atalho: ${LOJA.whatsapp}`)).toBeInTheDocument();
    expect(api.contar("GET /api/loja")).toBe(1);
  });

  it("falha é a mesma para todos e nova tentativa de um atualiza todos com uma solicitação", async () => {
    const api = simularApi({ "GET /api/loja": [() => erro(500), () => json(200, LOJA)] });
    abrir();
    expect(await screen.findByText("Cabeçalho: falha")).toBeInTheDocument();
    expect(screen.getByText("Rodapé: falha")).toBeInTheDocument();
    expect(screen.getByText("Atalho: sem dados")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo (Rodapé)" }));
    expect(await screen.findByText(`Cabeçalho: ${LOJA.nome}`)).toBeInTheDocument();
    expect(screen.getByText(`Rodapé: ${LOJA.nome}`)).toBeInTheDocument();
    expect(screen.getByText(`Atalho: ${LOJA.whatsapp}`)).toBeInTheDocument();
    expect(api.contar("GET /api/loja")).toBe(2);
  });

  it("serviço fora do ar também é compartilhado", async () => {
    const api = simularApi({ "GET /api/loja": () => erro(503) });
    abrir();
    expect(await screen.findByText("Cabeçalho: indisponivel")).toBeInTheDocument();
    expect(screen.getByText("Rodapé: indisponivel")).toBeInTheDocument();
    expect(api.contar("GET /api/loja")).toBe(1);
  });

  it("sair do layout cancela a solicitação em andamento", async () => {
    const sinais: (AbortSignal | null | undefined)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((_entrada, init) => {
      sinais.push(init?.signal);
      return new Promise<Response>(() => {});
    });
    const { unmount } = abrir();
    await waitFor(() => expect(sinais).toHaveLength(1));
    unmount();
    expect(sinais[0]?.aborted).toBe(true);
  });

  it("usar os dados fora do provedor é erro de montagem, não uma chamada escondida", () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Consumidor nome="Solto" />)).toThrow(/ProvedorLoja/);
    expect(fetch).not.toHaveBeenCalled();
  });
});
