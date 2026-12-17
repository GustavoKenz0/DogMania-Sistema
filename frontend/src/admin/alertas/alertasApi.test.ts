import { describe, expect, it } from "vitest";
import { ErroApi } from "../../api/cliente";
import { ESTADOS, MAX_EVENTOS, lerPainel, rebaixarSeVelho } from "./alertasApi";

const EVENTO = {
  id: "e0000000-0000-4000-8000-000000000001",
  tipo: "falha",
  componente: "banco",
  ocorrido_em: "2026-12-16T10:00:00Z",
  descricao: "Banco de dados inacessível.",
  email_enviado: true,
};

describe("interpretação do estado (F15: resposta ambígua nunca vira normal)", () => {
  it("cada estado do contrato tem título e explicação próprios", () => {
    const titulos = Object.values(ESTADOS).map((e) => e.titulo);
    expect(new Set(titulos).size).toBe(6);
    expect(ESTADOS.normal.titulo).toBe("Funcionando normalmente");
    expect(ESTADOS.nao_configurado.titulo).toBe("Monitoramento não configurado");
  });

  it("mantém um painel válido", () => {
    const painel = lerPainel({
      estado: "falha",
      verificado_em: "2026-12-16T10:01:00Z",
      eventos: [EVENTO],
    });
    expect(painel.estado).toBe("falha");
    expect(painel.verificado_em).toBe("2026-12-16T10:01:00Z");
    expect(painel.eventos).toEqual([EVENTO]);
  });

  it("estado fora do contrato vira desconhecido", () => {
    expect(lerPainel({ estado: "ok", verificado_em: null, eventos: [] }).estado).toBe(
      "desconhecido",
    );
    expect(lerPainel({ verificado_em: null, eventos: [] }).estado).toBe("desconhecido");
  });

  it("normal sem hora de verificação vira desconhecido", () => {
    expect(lerPainel({ estado: "normal", verificado_em: null, eventos: [] }).estado).toBe(
      "desconhecido",
    );
    expect(lerPainel({ estado: "normal", verificado_em: "ontem", eventos: [] }).estado).toBe(
      "desconhecido",
    );
  });

  it("descarta eventos malformados e ordena do mais recente ao mais antigo", () => {
    const recuperacao = {
      ...EVENTO,
      id: "e2",
      tipo: "recuperacao",
      ocorrido_em: "2026-12-16T11:00:00Z",
    };
    const painel = lerPainel({
      estado: "normal",
      verificado_em: "2026-12-16T11:01:00Z",
      eventos: [EVENTO, { ...EVENTO, id: "e3", tipo: "talvez" }, null, recuperacao],
    });
    expect(painel.eventos.map((e) => e.id)).toEqual(["e2", EVENTO.id]);
    expect(painel.eventosIlegiveis).toBe(2);
    expect(painel.estado).toBe("desconhecido");
  });

  it(`mostra no máximo ${MAX_EVENTOS} eventos (RF-OPS-01)`, () => {
    const eventos = Array.from({ length: 40 }, (_, i) => ({ ...EVENTO, id: `e${i}` }));
    expect(lerPainel({ estado: "falha", verificado_em: null, eventos }).eventos).toHaveLength(30);
  });

  it("corpo que não é painel é falha, não normal", () => {
    expect(() => lerPainel(null)).toThrow(ErroApi);
    expect(() => lerPainel("<html>")).toThrow(ErroApi);
    expect(() => lerPainel({ estado: "normal", verificado_em: null })).toThrow(ErroApi);
  });
});

describe("revisão: verificação velha ou no futuro e eventos ilegíveis", () => {
  const AGORA = new Date("2026-12-16T17:30:00Z");
  const minutos = (n: number) => new Date(AGORA.getTime() + n * 60_000).toISOString();
  const normal = (verificado: string) =>
    lerPainel({ estado: "normal", verificado_em: verificado, eventos: [] }, AGORA).estado;

  it("normal vale até 5 minutos depois da verificação", () => {
    expect(normal(minutos(-4.9))).toBe("normal");
    expect(normal(minutos(-5.1))).toBe("desconhecido");
  });

  it("verificação mais de 1 minuto no futuro é desconhecida", () => {
    expect(normal(minutos(0.9))).toBe("normal");
    expect(normal(minutos(1.1))).toBe("desconhecido");
  });

  it("dados na tela que envelhecem deixam de dizer normal", () => {
    const painel = lerPainel({ estado: "normal", verificado_em: minutos(-1), eventos: [] }, AGORA);
    expect(rebaixarSeVelho(painel, new Date(AGORA.getTime() + 3 * 60_000)).estado).toBe("normal");
    expect(rebaixarSeVelho(painel, new Date(AGORA.getTime() + 5 * 60_000)).estado).toBe(
      "desconhecido",
    );
  });

  it("evento ilegível conta e rebaixa normal; uma falha conhecida continua falha", () => {
    const ruim = { ...EVENTO, componente: "dns" };
    const comNormal = lerPainel(
      { estado: "normal", verificado_em: minutos(-1), eventos: [ruim] },
      AGORA,
    );
    expect(comNormal).toMatchObject({ estado: "desconhecido", eventosIlegiveis: 1, eventos: [] });
    const comFalha = lerPainel(
      { estado: "falha", verificado_em: minutos(-1), eventos: [ruim] },
      AGORA,
    );
    expect(comFalha).toMatchObject({ estado: "falha", eventosIlegiveis: 1 });
  });

  it("o corte em 30 eventos não conta como ilegível", () => {
    const eventos = Array.from({ length: 40 }, (_, i) => ({ ...EVENTO, id: `e${i}` }));
    expect(
      lerPainel({ estado: "falha", verificado_em: null, eventos }, AGORA).eventosIlegiveis,
    ).toBe(0);
  });
});
