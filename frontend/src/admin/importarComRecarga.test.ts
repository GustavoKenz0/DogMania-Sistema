import { describe, expect, it, vi } from "vitest";
import { importarComRecarga } from "./importarComRecarga";

const CHAVE = "dogmania:painel-recarregado";

function memoria(): Storage {
  const dados = new Map<string, string>();
  return {
    get length() {
      return dados.size;
    },
    clear: () => dados.clear(),
    getItem: (k) => dados.get(k) ?? null,
    key: (i) => [...dados.keys()][i] ?? null,
    removeItem: (k) => void dados.delete(k),
    setItem: (k, v) => void dados.set(k, v),
  };
}

const Painel = () => null;
const Reserva = () => null;

describe("importarComRecarga (pacote do painel carregado sob demanda)", () => {
  it("devolve o módulo e limpa a marca de recarga quando o import funciona", async () => {
    const armazenamento = memoria();
    armazenamento.setItem(CHAVE, "1");
    const recarregar = vi.fn();
    const modulo = await importarComRecarga(() => Promise.resolve({ default: Painel }), {
      armazenamento,
      recarregar,
      reserva: Reserva,
    });
    expect(modulo.default).toBe(Painel);
    expect(armazenamento.getItem(CHAVE)).toBeNull();
    expect(recarregar).not.toHaveBeenCalled();
  });

  it("na primeira falha (versão nova publicada com a aba aberta), recarrega a página uma vez", async () => {
    const armazenamento = memoria();
    const recarregar = vi.fn();
    const pendente = importarComRecarga(() => Promise.reject(new Error("Failed to fetch dynamically imported module")), {
      armazenamento,
      recarregar,
      reserva: Reserva,
    });
    await vi.waitFor(() => expect(recarregar).toHaveBeenCalledTimes(1));
    expect(armazenamento.getItem(CHAVE)).toBe("1");
    // Não resolve: a página vai ser recarregada, e o Suspense segue mostrando "Abrindo o painel…".
    const resultado = await Promise.race([pendente.then(() => "resolveu"), Promise.resolve("pendente")]);
    expect(resultado).toBe("pendente");
  });

  it("se falhar de novo depois da recarga, mostra a tela de falha em vez de ficar em branco ou em laço", async () => {
    const armazenamento = memoria();
    armazenamento.setItem(CHAVE, "1");
    const recarregar = vi.fn();
    const modulo = await importarComRecarga(() => Promise.reject(new Error("offline")), {
      armazenamento,
      recarregar,
      reserva: Reserva,
    });
    expect(modulo.default).toBe(Reserva);
    expect(recarregar).not.toHaveBeenCalled();
  });

  it("sem sessionStorage (bloqueado pelo navegador), não recarrega: mostra a tela de falha", async () => {
    const armazenamento = memoria();
    armazenamento.getItem = () => {
      throw new Error("bloqueado");
    };
    const recarregar = vi.fn();
    const modulo = await importarComRecarga(() => Promise.reject(new Error("offline")), {
      armazenamento,
      recarregar,
      reserva: Reserva,
    });
    expect(modulo.default).toBe(Reserva);
    expect(recarregar).not.toHaveBeenCalled();
  });
});
