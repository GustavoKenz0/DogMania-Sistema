import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaAdmin } from "../AreaAdmin";
import { ProvedorSessao } from "../ContextoSessao";
import type { SessaoAdmin } from "../sessaoApi";
import type { EstadoMonitoramento, PainelAlertas } from "./alertasApi";
import { TelaAlertas } from "./TelaAlertas";

/**
 * F15 — tela de Alertas (frontend do Lote 3). A API é simulada no formato do contrato
 * congelado (PainelAlertas); monitor, e-mail e worker vêm na fase seguinte.
 */

function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SESSAO: SessaoAdmin = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-123",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

// Relógio controlado: a verificação de 17:30 tem 1 minuto (o limite de "normal" é 5).
const AGORA = new Date("2026-12-16T17:31:00Z");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
});
afterEach(() => {
  vi.useRealTimers();
});

function painel(parcial: Partial<PainelAlertas> = {}): PainelAlertas {
  return {
    estado: "normal",
    verificado_em: "2026-12-16T17:30:00Z",
    eventos: [],
    ...parcial,
  };
}

const QUEDA = {
  id: "e0000000-0000-4000-8000-000000000001",
  tipo: "falha" as const,
  componente: "banco" as const,
  ocorrido_em: "2026-12-16T13:00:00Z",
  descricao: "Banco de dados inacessível.",
  email_enviado: true,
};
const VOLTA = {
  id: "e0000000-0000-4000-8000-000000000002",
  tipo: "recuperacao" as const,
  componente: "banco" as const,
  ocorrido_em: "2026-12-16T13:05:00Z",
  descricao: "Banco de dados voltou a responder.",
  email_enviado: false,
};

type Tratador = () => Response | Promise<Response>;

function simularApi(alertas: Tratador | Tratador[]) {
  let consultas = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada) => {
    const url = new URL(String(entrada), "http://localhost");
    if (url.pathname === "/api/admin/sessao") {
      const expira = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      return json(200, { ...SESSAO, expira_em: expira });
    }
    if (url.pathname === "/api/admin/alertas") {
      consultas += 1;
      const tratador = Array.isArray(alertas)
        ? (alertas[Math.min(consultas - 1, alertas.length - 1)] as Tratador)
        : alertas;
      return tratador();
    }
    throw new Error(`rota não simulada: ${url.pathname}`);
  });
  return () => consultas;
}

function abrir() {
  return render(
    <MemoryRouter initialEntries={["/dogmania-painel/alertas"]}>
      <Routes>
        <Route path="/dogmania-painel/*" element={<AreaAdmin />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Tela isolada com intervalo curto, para testar a atualização periódica com relógio real. */
function abrirComIntervalo(intervaloMs: number, perdeuAcesso = vi.fn()) {
  render(
    <MemoryRouter>
      <ProvedorSessao valor={{ sessao: SESSAO, perdeuAcesso }}>
        <TelaAlertas intervaloMs={intervaloMs} />
      </ProvedorSessao>
    </MemoryRouter>,
  );
  return perdeuAcesso;
}

const cartaoEstado = () => screen.getByRole("region", { name: "Situação atual" });

describe("alertas (F15): estado atual", () => {
  it("normal, com a última verificação em Brasília", async () => {
    simularApi(() => json(200, painel()));
    abrir();
    await screen.findByRole("heading", { name: "Funcionando normalmente" });
    expect(cartaoEstado()).toHaveTextContent("Última verificação: 16/12/2026, 14:30");
    expect(document.title).toBe("Alertas — Painel Dogmania");
    expect(screen.getByText("Nenhuma falha ou recuperação registrada.")).toBeInTheDocument();
  });

  const casos: [EstadoMonitoramento, string][] = [
    ["normal", "Funcionando normalmente"],
    ["falha", "Falha detectada"],
    ["repouso", "Serviço em repouso"],
    ["desconhecido", "Situação desconhecida"],
    ["nao_configurado", "Monitoramento não configurado"],
    ["indisponivel", "Monitoramento indisponível"],
  ];
  it.each(casos)("estado %s tem texto e ícone próprios (não só cor)", async (estado, titulo) => {
    simularApi(() => json(200, painel({ estado })));
    abrir();
    await screen.findByRole("heading", { name: titulo });
    const cartao = cartaoEstado();
    expect(cartao).toHaveAttribute("data-estado", estado);
    expect(cartao.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("não configurado orienta sem expor segredos", async () => {
    simularApi(() => json(200, painel({ estado: "nao_configurado", verificado_em: null })));
    abrir();
    await screen.findByRole("heading", { name: "Monitoramento não configurado" });
    const cartao = cartaoEstado();
    expect(cartao).toHaveTextContent("não estão sendo detectadas nem avisadas por e-mail");
    expect(cartao).toHaveTextContent("quem cuida da hospedagem");
    expect(cartao).not.toHaveTextContent("@");
    expect(cartao).toHaveTextContent("Última verificação: ainda não houve");
  });

  it("resposta ambígua aparece como desconhecida, nunca como normal", async () => {
    simularApi(() => json(200, { estado: "ok", verificado_em: null, eventos: [] }));
    abrir();
    expect(
      await screen.findByRole("heading", { name: "Situação desconhecida" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Funcionando normalmente")).toBeNull();
  });
});

describe("alertas (F15): eventos de falha e recuperação (RN-40)", () => {
  it("lista do mais recente ao mais antigo, com componente, hora e e-mail", async () => {
    simularApi(() => json(200, painel({ eventos: [QUEDA, VOLTA] })));
    abrir();
    const lista = await screen.findByRole("list", { name: "Eventos recentes" });
    const itens = within(lista).getAllByRole("listitem");
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent("Recuperação");
    expect(itens[0]).toHaveTextContent("Banco de dados");
    expect(itens[0]).toHaveTextContent("16/12/2026, 10:05");
    expect(itens[0]).toHaveTextContent("Banco de dados voltou a responder.");
    expect(itens[0]).toHaveTextContent("E-mail não enviado");
    expect(itens[1]).toHaveTextContent("Falha");
    expect(itens[1]).toHaveTextContent("E-mail enviado ao responsável");
  });

  it("descrição do servidor é texto, nunca HTML", async () => {
    const malicioso = '<img src=x onerror="alert(1)">';
    simularApi(() => json(200, painel({ eventos: [{ ...QUEDA, descricao: malicioso }] })));
    const { container } = abrir();
    expect(await screen.findByText(malicioso)).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });
});

describe("alertas (F15): carregamento e falhas", () => {
  it("carregando na primeira consulta", async () => {
    let liberar: () => void = () => {};
    const resposta = new Promise<void>((r) => (liberar = r));
    simularApi(async () => {
      await resposta;
      return json(200, painel());
    });
    abrir();
    expect(await screen.findByText("Consultando os alertas…")).toBeInTheDocument();
    liberar();
    expect(await screen.findByRole("heading", { name: "Funcionando normalmente" })).toBeVisible();
  });

  it("falha na primeira consulta permite tentar de novo", async () => {
    simularApi([
      () => json(501, { codigo: "nao_implementado", mensagem: "x", campos: [] }),
      () => json(200, painel()),
    ]);
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível carregar");
    await userEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("heading", { name: "Funcionando normalmente" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Alertas", level: 1 })).toHaveFocus();
  });

  it("servidor fora do ar na primeira consulta: texto do painel, sem WhatsApp", async () => {
    simularApi(() => json(503, { codigo: "indisponivel", mensagem: "x", campos: [] }));
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("O servidor da loja não respondeu agora.");
    expect(alerta).not.toHaveTextContent(/WhatsApp|Monitoramento indisponível/);
  });

  it("401 devolve o login (RN-44)", async () => {
    simularApi(() => json(401, { codigo: "nao_autenticado", mensagem: "x", campos: [] }));
    abrir();
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeInTheDocument();
  });
});

describe("alertas (F15): atualização periódica discreta", () => {
  it("atualiza sozinha sem 'carregando' e anuncia só a mudança de estado", async () => {
    const consultas = simularApi([
      () => json(200, painel()),
      () => json(200, painel()),
      () => json(200, painel({ estado: "falha", eventos: [QUEDA] })),
    ]);
    abrirComIntervalo(40);
    await screen.findByRole("heading", { name: "Funcionando normalmente" });
    const aviso = screen.getByTestId("anuncio-estado");
    expect(aviso).toBeEmptyDOMElement();
    await waitFor(() => expect(consultas()).toBeGreaterThanOrEqual(2));
    expect(aviso).toBeEmptyDOMElement();
    expect(screen.queryByText("Consultando os alertas…")).toBeNull();
    await screen.findByRole("heading", { name: "Falha detectada" });
    expect(aviso).toHaveTextContent("A situação mudou: Falha detectada");
  });

  it("não tira o foco de quem está usando a tela", async () => {
    simularApi([() => json(200, painel()), () => json(200, painel({ estado: "falha" }))]);
    abrirComIntervalo(40);
    const botao = await screen.findByRole("button", { name: "Atualizar agora" });
    botao.focus();
    await screen.findByRole("heading", { name: "Falha detectada" });
    expect(botao).toHaveFocus();
  });

  it("falha na atualização mantém os dados com aviso, sem virar normal", async () => {
    simularApi([
      () => json(200, painel({ estado: "falha", eventos: [QUEDA] })),
      () => json(503, { codigo: "indisponivel", mensagem: "x", campos: [] }),
    ]);
    abrirComIntervalo(40);
    await screen.findByRole("heading", { name: "Falha detectada" });
    expect(
      await screen.findByText(
        "Não foi possível atualizar agora. As informações abaixo podem estar desatualizadas.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Falha detectada" })).toBeInTheDocument();
    expect(screen.queryByText("Funcionando normalmente")).toBeNull();
  });

  it("401 durante a atualização avisa a sessão e para de consultar", async () => {
    const consultas = simularApi([
      () => json(200, painel()),
      () => json(401, { codigo: "nao_autenticado", mensagem: "x", campos: [] }),
    ]);
    const perdeuAcesso = abrirComIntervalo(30);
    await waitFor(() => expect(perdeuAcesso).toHaveBeenCalledTimes(1));
    const depois = consultas();
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(consultas()).toBe(depois);
  });

  it("'Atualizar agora' consulta na hora", async () => {
    const consultas = simularApi([
      () => json(200, painel()),
      () => json(200, painel({ estado: "repouso" })),
    ]);
    abrirComIntervalo(60_000);
    await screen.findByRole("heading", { name: "Funcionando normalmente" });
    await userEvent.click(screen.getByRole("button", { name: "Atualizar agora" }));
    expect(await screen.findByRole("heading", { name: "Serviço em repouso" })).toBeVisible();
    expect(consultas()).toBe(2);
  });

  it("pausa com a aba oculta e consulta ao voltar", async () => {
    const consultas = simularApi(() => json(200, painel()));
    let oculta = false;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => oculta);
    abrirComIntervalo(30);
    await screen.findByRole("heading", { name: "Funcionando normalmente" });
    oculta = true;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(() => new Promise((r) => setTimeout(r, 60)));
    const enquantoOculta = consultas();
    await act(() => new Promise((r) => setTimeout(r, 120)));
    expect(consultas()).toBe(enquantoOculta);
    oculta = false;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(consultas()).toBeGreaterThan(enquantoOculta));
  });
});

describe("revisão: apontamentos dos alertas", () => {
  it("eventos ilegíveis são contados e normal vira desconhecido", async () => {
    simularApi(() =>
      json(200, { ...painel(), eventos: [QUEDA, { ...QUEDA, id: "x", tipo: "talvez" }, null] }),
    );
    abrir();
    await screen.findByRole("heading", { name: "Situação desconhecida" });
    expect(screen.getByText("2 eventos não puderam ser lidos.")).toBeInTheDocument();
  });

  it("falhas seguidas: com os dados passando de 5 minutos, deixa de dizer normal", async () => {
    simularApi([
      () => json(200, painel()),
      () => json(503, { codigo: "indisponivel", mensagem: "x", campos: [] }),
    ]);
    abrirComIntervalo(40);
    await screen.findByRole("heading", { name: "Funcionando normalmente" });
    await screen.findByText(
      "Não foi possível atualizar agora. As informações abaixo podem estar desatualizadas.",
    );
    expect(screen.getByRole("heading", { name: "Funcionando normalmente" })).toBeInTheDocument();
    vi.setSystemTime(new Date("2026-12-16T17:36:00Z"));
    expect(await screen.findByRole("heading", { name: "Situação desconhecida" })).toBeVisible();
  });

  it("consulta pendurada (sem resposta): com os dados passando de 5 minutos, deixa de dizer normal", async () => {
    // Revisão F08–F15: antes, só uma resposta (ou um erro) reavaliava a idade dos dados.
    simularApi([() => json(200, painel()), () => new Promise<Response>(() => {})]);
    abrirComIntervalo(40);
    await screen.findByRole("heading", { name: "Funcionando normalmente" });
    // Deixa a segunda consulta começar e ficar sem resposta.
    await new Promise((resolver) => setTimeout(resolver, 80));
    expect(screen.getByRole("heading", { name: "Funcionando normalmente" })).toBeInTheDocument();
    vi.setSystemTime(new Date("2026-12-16T17:36:00Z"));
    expect(await screen.findByRole("heading", { name: "Situação desconhecida" })).toBeVisible();
  });

  it("falha de atualização e retomada são anunciadas na região fixa", async () => {
    simularApi([
      () => json(200, painel()),
      () => json(503, { codigo: "indisponivel", mensagem: "x", campos: [] }),
      () => json(200, painel()),
    ]);
    abrirComIntervalo(40);
    const anuncio = await screen.findByTestId("anuncio-estado");
    await waitFor(() =>
      expect(anuncio).toHaveTextContent(
        "Não foi possível atualizar agora. As informações podem estar desatualizadas.",
      ),
    );
    await waitFor(() => expect(anuncio).toHaveTextContent("Alertas atualizados de novo."));
  });

  it("sai da falha inicial pela consulta periódica e leva o foco ao título", async () => {
    simularApi([
      () => json(501, { codigo: "nao_implementado", mensagem: "x", campos: [] }),
      () => json(200, painel()),
    ]);
    abrirComIntervalo(40);
    await screen.findByRole("alert");
    expect(await screen.findByRole("heading", { name: "Funcionando normalmente" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Alertas", level: 1 })).toHaveFocus();
    expect(screen.getByTestId("anuncio-estado")).toHaveTextContent("Alertas atualizados de novo.");
  });

  it("Atualizar agora vence a consulta periódica atrasada", async () => {
    let liberar: () => void = () => {};
    const atrasada = new Promise<void>((r) => (liberar = r));
    const consultas = simularApi([
      () => json(200, painel()),
      async () => {
        await atrasada;
        return json(200, painel({ estado: "falha" }));
      },
      () => json(200, painel({ estado: "repouso" })),
    ]);
    abrirComIntervalo(40);
    await screen.findByRole("heading", { name: "Funcionando normalmente" });
    await waitFor(() => expect(consultas()).toBe(2));
    await userEvent.click(screen.getByRole("button", { name: "Atualizar agora" }));
    await screen.findByRole("heading", { name: "Serviço em repouso" });
    liberar();
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(screen.getByRole("heading", { name: "Serviço em repouso" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Falha detectada" })).toBeNull();
  });

  it("nenhuma consulta depois de sair da tela", async () => {
    const consultas = simularApi(() => json(200, painel()));
    const { unmount } = render(
      <MemoryRouter>
        <ProvedorSessao valor={{ sessao: SESSAO, perdeuAcesso: vi.fn() }}>
          <TelaAlertas intervaloMs={30} />
        </ProvedorSessao>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Funcionando normalmente" });
    unmount();
    const aoSair = consultas();
    await new Promise((r) => setTimeout(r, 120));
    expect(consultas()).toBe(aoSair);
  });
});
