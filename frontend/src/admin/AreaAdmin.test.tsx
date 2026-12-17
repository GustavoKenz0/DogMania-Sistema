import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AreaAdmin } from "./AreaAdmin";

type Tratador = (corpo: unknown, cabecalhos: Headers) => Response | Promise<Response>;

function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const erro = (status: number, codigo: string, mensagem: string) =>
  json(status, { codigo, mensagem, campos: [] });

function sessao(papel: "ADMIN" | "SUPER_ADMIN" = "ADMIN", expiraEmMs = 2 * 60 * 60 * 1000) {
  return {
    conta_id: "00000000-0000-4000-8000-000000000001",
    papel,
    csrf_token: "csrf-123",
    expira_em: new Date(Date.now() + expiraEmMs).toISOString(),
  };
}

const listaVazia = () =>
  json(200, {
    itens: [],
    total: 0,
    pagina: 1,
    tamanho: 24,
    total_paginas: 0,
    contagem: { todos: 0, a_venda: 0, sem_estoque: 0 },
  });

/** Simula a API por "MÉTODO caminho"; cada rota pode ter uma fila de respostas. */
function simularApi(rotas: Record<string, Tratador | Tratador[]>) {
  const chamadas: { chave: string; corpo: unknown; cabecalhos: Headers }[] = [];
  const espiao = vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = new URL(String(entrada), "http://localhost");
    const chave = `${init?.method ?? "GET"} ${url.pathname}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    const cabecalhos = new Headers(init?.headers);
    chamadas.push({ chave, corpo, cabecalhos });
    // O painel principal lista os produtos (F08, Lote 2A): sem rota própria, a lista vem vazia.
    const tratador = rotas[chave] ?? (chave === "GET /api/admin/produtos" ? listaVazia : undefined);
    if (!tratador) throw new Error(`rota não simulada: ${chave}`);
    // Fila: consome as respostas em ordem e repete a última.
    const proximo = Array.isArray(tratador)
      ? (tratador.length > 1 ? tratador.shift() : tratador[0])
      : tratador;
    if (!proximo) throw new Error(`fila vazia: ${chave}`);
    return proximo(corpo, cabecalhos);
  });
  return { chamadas, espiao };
}

function Endereco() {
  const local = useLocation();
  return <span data-testid="endereco">{`${local.pathname}${local.hash}`}</span>;
}

function abrir(caminho = "/dogmania-painel") {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/dogmania-painel/*" element={<AreaAdmin />} />
        <Route path="/" element={<h1>Vitrine</h1>} />
      </Routes>
      <Endereco />
    </MemoryRouter>,
  );
}

async function preencherLogin(email = "loja@dogmania.com.br", senha = "senha-da-loja-123") {
  const usuario = userEvent.setup();
  await usuario.type(await screen.findByLabelText("E-mail"), email);
  await usuario.type(screen.getByLabelText("Senha"), senha);
  return usuario;
}

describe("área administrativa: sessão (F07)", () => {
  it("sessão válida abre o painel com a conta, Ver loja e Sair", async () => {
    simularApi({ "GET /api/admin/sessao": () => json(200, sessao("SUPER_ADMIN")) });
    abrir();
    expect(await screen.findByRole("heading", { name: "Painel da loja" })).toBeInTheDocument();
    expect(screen.getByText(/Dono/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver loja" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
  });

  it("enquanto confere a sessão, informa que está carregando", () => {
    vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise(() => {}));
    abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Conferindo seu acesso");
  });

  it("sem sessão mostra o login", async () => {
    simularApi({ "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre.") });
    abrir();
    expect(await screen.findByRole("heading", { name: "Entrar no painel" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sair" })).not.toBeInTheDocument();
  });

  it("falha ao conferir a sessão não vira login e permite tentar de novo", async () => {
    simularApi({
      "GET /api/admin/sessao": [
        () => erro(503, "servico_indisponivel", "Indisponível"),
        () => json(200, sessao()),
      ],
    });
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível confirmar seu acesso");
    expect(screen.queryByLabelText("Senha")).not.toBeInTheDocument();
    await userEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("heading", { name: "Painel da loja" })).toBeInTheDocument();
  });

  it("sessão vencida volta ao login e esconde o painel", async () => {
    simularApi({
      "GET /api/admin/sessao": [
        () => json(200, sessao("ADMIN", -2000)),
        () => erro(401, "nao_autenticado", "Entre."),
      ],
    });
    abrir();
    await screen.findByRole("heading", { name: "Painel da loja" });
    expect(
      await screen.findByText("Sua sessão expirou. Entre de novo.", {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Painel da loja" })).not.toBeInTheDocument();
  });
});

describe("área administrativa: conferência do prazo da sessão (revisão F08–F15)", () => {
  it("falha de rede ao conferir o prazo mantém o painel (nada digitado se perde)", async () => {
    simularApi({
      "GET /api/admin/sessao": [
        () => json(200, sessao("ADMIN", -2000)),
        () => erro(503, "servico_indisponivel", "Indisponível"),
        () => new Promise<Response>(() => {}),
      ],
    });
    abrir();
    await screen.findByRole("heading", { name: "Painel da loja" });
    // A conferência roda ~1 s depois do prazo e falha com 503.
    await new Promise((resolver) => setTimeout(resolver, 1500));
    expect(screen.getByRole("heading", { name: "Painel da loja" })).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível confirmar seu acesso/)).not.toBeInTheDocument();
    expect(screen.queryByText("Sua sessão expirou. Entre de novo.")).not.toBeInTheDocument();
  });

  it("depois da falha passageira, tenta de novo; 401 aí sim volta ao login", async () => {
    const { chamadas } = simularApi({
      "GET /api/admin/sessao": [
        () => json(200, sessao("ADMIN", -2000)),
        () => erro(503, "servico_indisponivel", "Indisponível"),
        () => erro(401, "nao_autenticado", "Entre."),
      ],
    });
    abrir();
    await screen.findByRole("heading", { name: "Painel da loja" });
    expect(
      await screen.findByText("Sua sessão expirou. Entre de novo.", {}, { timeout: 6000 }),
    ).toBeInTheDocument();
    expect(chamadas.filter((c) => c.chave === "GET /api/admin/sessao")).toHaveLength(3);
  }, 10_000);
});

describe("área administrativa: login (F07)", () => {
  it("entra com e-mail e senha e abre o painel", async () => {
    const { chamadas } = simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
      "POST /api/admin/sessao": () => json(200, sessao()),
    });
    abrir();
    const usuario = await preencherLogin();
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("heading", { name: "Painel da loja" })).toBeInTheDocument();
    expect(screen.getByText(/Conta da loja/)).toBeInTheDocument();
    const login = chamadas.find((c) => c.chave === "POST /api/admin/sessao");
    expect(login?.corpo).toEqual({ email: "loja@dogmania.com.br", senha: "senha-da-loja-123" });
  });

  it("mostra e oculta a senha", async () => {
    simularApi({ "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre.") });
    abrir();
    const senha = await screen.findByLabelText("Senha");
    expect(senha).toHaveAttribute("type", "password");
    const alternar = screen.getByRole("button", { name: "Mostrar senha" });
    await userEvent.click(alternar);
    expect(senha).toHaveAttribute("type", "text");
    expect(alternar).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(alternar);
    expect(senha).toHaveAttribute("type", "password");
  });

  it("campos vazios ou e-mail inválido não chegam ao servidor", async () => {
    const { chamadas } = simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
    });
    abrir();
    await screen.findByLabelText("E-mail");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(screen.getByText("Informe o e-mail.")).toBeInTheDocument();
    expect(screen.getByText("Informe a senha.")).toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toHaveAttribute("aria-invalid", "true");
    await userEvent.type(screen.getByLabelText("E-mail"), "sem-arroba");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(screen.getByText("Informe um e-mail válido.")).toBeInTheDocument();
    expect(chamadas.filter((c) => c.chave === "POST /api/admin/sessao")).toHaveLength(0);
  });

  it.each([
    [401, "credenciais_invalidas", "E-mail ou senha incorretos, ou conta sem acesso ao painel."],
    [429, "muitas_tentativas", "Muitas tentativas. Aguarde alguns minutos e tente de novo."],
  ])("recusa %s mostra a mensagem do servidor e conserva o e-mail", async (s, c, m) => {
    simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
      "POST /api/admin/sessao": () => erro(s, c, m),
    });
    abrir();
    const usuario = await preencherLogin();
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(m);
    expect(screen.getByLabelText("E-mail")).toHaveValue("loja@dogmania.com.br");
    expect(screen.queryByRole("heading", { name: "Painel da loja" })).not.toBeInTheDocument();
  });

  it("indisponibilidade não parece senha errada", async () => {
    simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
      "POST /api/admin/sessao": () => {
        throw new TypeError("Failed to fetch");
      },
    });
    abrir();
    const usuario = await preencherLogin();
    await usuario.click(screen.getByRole("button", { name: "Entrar" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível falar com a loja agora");
    expect(alerta).not.toHaveTextContent("incorretos");
  });

  it("não envia duas vezes enquanto espera a resposta", async () => {
    let liberar: (r: Response) => void = () => {};
    const { chamadas } = simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
      "POST /api/admin/sessao": () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    const usuario = await preencherLogin();
    const botao = screen.getByRole("button", { name: "Entrar" });
    await usuario.click(botao);
    expect(await screen.findByRole("button", { name: "Entrando…" })).toBeDisabled();
    await usuario.click(screen.getByRole("button", { name: "Entrando…" }));
    expect(chamadas.filter((c) => c.chave === "POST /api/admin/sessao")).toHaveLength(1);
    liberar(json(200, sessao()));
    await screen.findByRole("heading", { name: "Painel da loja" });
  });
});

describe("área administrativa: sair (F07)", () => {
  it("sair envia o CSRF e volta ao login", async () => {
    const { chamadas } = simularApi({
      "GET /api/admin/sessao": () => json(200, sessao()),
      "DELETE /api/admin/sessao": () => new Response(null, { status: 204 }),
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Sair" }));
    expect(await screen.findByRole("heading", { name: "Entrar no painel" })).toBeInTheDocument();
    const saida = chamadas.find((c) => c.chave === "DELETE /api/admin/sessao");
    expect(saida?.cabecalhos.get("X-CSRF-Token")).toBe("csrf-123");
  });

  it("falha ao sair não finge que saiu", async () => {
    simularApi({
      "GET /api/admin/sessao": () => json(200, sessao()),
      "DELETE /api/admin/sessao": () => erro(503, "servico_indisponivel", "Indisponível"),
    });
    abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Sair" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível sair agora");
    expect(screen.getByRole("heading", { name: "Painel da loja" })).toBeInTheDocument();
  });
});

describe("recuperação de senha (F07)", () => {
  it("pede o link e mostra a mesma confirmação exista ou não a conta", async () => {
    const { chamadas } = simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
      "POST /api/admin/senha/recuperacao": () => new Response(null, { status: 202 }),
    });
    abrir();
    await userEvent.click(await screen.findByRole("link", { name: "Esqueci minha senha" }));
    await userEvent.type(await screen.findByLabelText("E-mail"), "dono@dogmania.com.br");
    await userEvent.click(screen.getByRole("button", { name: "Enviar link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Se este e-mail tiver acesso ao painel, enviamos um link válido por 30 minutos.",
    );
    const pedido = chamadas.find((c) => c.chave === "POST /api/admin/senha/recuperacao");
    expect(pedido?.corpo).toEqual({ email: "dono@dogmania.com.br" });
  });

  it("define a nova senha com o link e tira o token do endereço", async () => {
    const { chamadas } = simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
      "POST /api/admin/senha/redefinicao": () => new Response(null, { status: 204 }),
    });
    abrir("/dogmania-painel/redefinir-senha#token=abc_DEF-123");
    await screen.findByRole("heading", { name: "Criar nova senha" });
    await waitFor(() =>
      expect(screen.getByTestId("endereco")).toHaveTextContent(/^\/dogmania-painel\/redefinir-senha$/),
    );
    const usuario = userEvent.setup();
    await usuario.type(screen.getByLabelText("Nova senha"), "senha-nova-123");
    await usuario.type(screen.getByLabelText("Repita a nova senha"), "senha-nova-123");
    await usuario.click(screen.getByRole("button", { name: "Salvar nova senha" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Senha alterada");
    const pedido = chamadas.find((c) => c.chave === "POST /api/admin/senha/redefinicao");
    expect(pedido?.corpo).toEqual({ token: "abc_DEF-123", nova_senha: "senha-nova-123" });
  });

  it("valida tamanho e confirmação antes de enviar", async () => {
    const { chamadas } = simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
    });
    abrir("/dogmania-painel/redefinir-senha#token=abc");
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText("Nova senha"), "curta");
    await usuario.type(screen.getByLabelText("Repita a nova senha"), "outra");
    await usuario.click(screen.getByRole("button", { name: "Salvar nova senha" }));
    expect(screen.getByText("A senha precisa ter de 12 a 128 caracteres.")).toBeInTheDocument();
    expect(screen.getByText("As senhas não são iguais.")).toBeInTheDocument();
    expect(chamadas.some((c) => c.chave.startsWith("POST"))).toBe(false);
  });

  it("link inválido oferece pedir outro", async () => {
    simularApi({
      "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre."),
      "POST /api/admin/senha/redefinicao": () =>
        erro(400, "link_invalido", "Este link é inválido, já foi usado ou venceu. Peça um novo."),
    });
    abrir("/dogmania-painel/redefinir-senha#token=velho");
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText("Nova senha"), "senha-nova-123");
    await usuario.type(screen.getByLabelText("Repita a nova senha"), "senha-nova-123");
    await usuario.click(screen.getByRole("button", { name: "Salvar nova senha" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("já foi usado ou venceu");
    expect(screen.getByRole("link", { name: "Pedir um novo link" })).toBeInTheDocument();
  });

  it("sem token no endereço explica e oferece pedir o link", async () => {
    simularApi({ "GET /api/admin/sessao": () => erro(401, "nao_autenticado", "Entre.") });
    abrir("/dogmania-painel/redefinir-senha");
    expect(await screen.findByText(/O link está incompleto/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pedir um novo link" })).toBeInTheDocument();
  });
});
