import { describe, expect, it, vi } from "vitest";
import { criarCanalCatalogo } from "./canalCatalogo";
import type { AmbienteCanal } from "./canalCatalogo";

/** Barramento falso: cada "aba" cria um canal; mensagens vão para as outras abas, como no navegador. */
function criarBarramento() {
  const canais: FakeCanal[] = [];
  class FakeCanal {
    onmessage: ((evento: MessageEvent) => void) | null = null;
    constructor(readonly nome: string) {
      canais.push(this);
    }
    postMessage(dados: unknown) {
      for (const outro of canais) {
        if (outro !== this && outro.nome === this.nome) outro.onmessage?.({ data: dados } as MessageEvent);
      }
    }
    close() {
      canais.splice(canais.indexOf(this), 1);
    }
  }
  return { FakeCanal, entregarDireto: (dados: unknown) => canais.forEach((c) => c.onmessage?.({ data: dados } as MessageEvent)) };
}

function ambiente(Canal?: AmbienteCanal["Canal"]): AmbienteCanal {
  return { Canal, armazenamento: null, alvoEventos: null, gerarId: () => crypto.randomUUID() };
}

describe("aviso de mudança entre abas (RF-COM-04, F17)", () => {
  it("outra aba recebe o aviso uma vez", () => {
    const { FakeCanal } = criarBarramento();
    const aba1 = criarCanalCatalogo(ambiente(FakeCanal));
    const aba2 = criarCanalCatalogo(ambiente(FakeCanal));
    const ouvinte = vi.fn();
    aba2.ouvir(ouvinte);
    aba1.avisar("categorias");
    expect(ouvinte).toHaveBeenCalledExactlyOnceWith("categorias");
  });

  it("ouvintes da própria aba também são avisados (painel atualiza sem recarregar)", () => {
    const { FakeCanal } = criarBarramento();
    const aba = criarCanalCatalogo(ambiente(FakeCanal));
    const ouvinte = vi.fn();
    aba.ouvir(ouvinte);
    aba.avisar("produtos");
    expect(ouvinte).toHaveBeenCalledExactlyOnceWith("produtos");
  });

  it("o mesmo aviso entregue duas vezes só dispara uma reação", () => {
    const { FakeCanal, entregarDireto } = criarBarramento();
    const aba = criarCanalCatalogo(ambiente(FakeCanal));
    const ouvinte = vi.fn();
    aba.ouvir(ouvinte);
    const aviso = { id: "a1", tipo: "produtos", em: 1 };
    entregarDireto(aviso);
    entregarDireto(aviso);
    expect(ouvinte).toHaveBeenCalledOnce();
  });

  it("mensagem malformada ou de tipo desconhecido é ignorada", () => {
    const { FakeCanal, entregarDireto } = criarBarramento();
    const aba = criarCanalCatalogo(ambiente(FakeCanal));
    const ouvinte = vi.fn();
    aba.ouvir(ouvinte);
    entregarDireto({ id: "x", tipo: "senhas", em: 1 });
    entregarDireto("texto");
    entregarDireto(null);
    entregarDireto({ tipo: "produtos" });
    expect(ouvinte).not.toHaveBeenCalled();
  });

  it("sem BroadcastChannel usa o evento storage do localStorage", () => {
    const alvo = new EventTarget();
    const dados = new Map<string, string>();
    const armazenamento = {
      setItem: (k: string, v: string) => void dados.set(k, v),
      removeItem: (k: string) => void dados.delete(k),
    };
    const aba1 = criarCanalCatalogo({ Canal: undefined, armazenamento, alvoEventos: alvo, gerarId: () => "id-1" });
    const aba2 = criarCanalCatalogo({ Canal: undefined, armazenamento, alvoEventos: alvo, gerarId: () => "id-2" });
    const ouvinte = vi.fn();
    aba2.ouvir(ouvinte);
    aba1.avisar("categorias");
    const chave = [...dados.keys()][0] ?? "";
    expect(chave).toContain("dogmania");
    // O navegador dispara "storage" só nas outras abas; aqui simulamos essa entrega.
    const evento = new Event("storage") as Event & { key: string; newValue: string | null };
    Object.assign(evento, { key: chave, newValue: dados.get(chave) ?? null });
    alvo.dispatchEvent(evento);
    alvo.dispatchEvent(evento);
    expect(ouvinte).toHaveBeenCalledExactlyOnceWith("categorias");
  });

  it("sem nenhum meio de aviso, avisar não quebra e a própria aba ainda é avisada", () => {
    const aba = criarCanalCatalogo(ambiente(undefined));
    const ouvinte = vi.fn();
    aba.ouvir(ouvinte);
    expect(() => aba.avisar("produtos")).not.toThrow();
    expect(ouvinte).toHaveBeenCalledOnce();
  });

  it("parar de ouvir remove o ouvinte", () => {
    const { FakeCanal } = criarBarramento();
    const aba1 = criarCanalCatalogo(ambiente(FakeCanal));
    const aba2 = criarCanalCatalogo(ambiente(FakeCanal));
    const ouvinte = vi.fn();
    const parar = aba2.ouvir(ouvinte);
    parar();
    aba1.avisar("produtos");
    expect(ouvinte).not.toHaveBeenCalled();
  });

  it("o aviso não leva dados além de id, tipo e momento", () => {
    const { FakeCanal } = criarBarramento();
    const espiao = vi.spyOn(FakeCanal.prototype, "postMessage");
    criarCanalCatalogo(ambiente(FakeCanal)).avisar("produtos");
    const enviado = espiao.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(enviado).sort()).toEqual(["em", "id", "tipo"]);
  });
});
