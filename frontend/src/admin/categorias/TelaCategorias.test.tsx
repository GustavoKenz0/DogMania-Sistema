import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { avisarMudancaCatalogo } from "../../sincronizacao/canalCatalogo";
import { AreaAdmin } from "../AreaAdmin";
import { MENSAGEM_INCERTO } from "./acoes";
import type { CategoriaAdmin } from "./categoriasApi";

// RF-COM-04: o aviso entre abas é espionado; o resto do canal segue o real.
vi.mock("../../sincronizacao/canalCatalogo", async (original) => ({
  ...(await original<typeof import("../../sincronizacao/canalCatalogo")>()),
  avisarMudancaCatalogo: vi.fn(),
}));
const aviso = vi.mocked(avisarMudancaCatalogo);

type Tratador = (corpo: unknown, cabecalhos: Headers) => Response | Promise<Response>;

function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const semCorpo = () => new Response(null, { status: 204 });
const erro = (status: number, codigo: string, mensagem: string, campos: unknown[] = []) =>
  json(status, { codigo, mensagem, campos });

const SESSAO = {
  conta_id: "00000000-0000-4000-8000-000000000001",
  papel: "ADMIN",
  csrf_token: "csrf-123",
  expira_em: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
};

const CAES = "c0000000-0000-4000-8000-000000000001";
const GATOS = "c0000000-0000-4000-8000-000000000002";
const RACOES = "c0000000-0000-4000-8000-000000000003";
const HIGIENE = "c0000000-0000-4000-8000-000000000004";
const RACAO_CAES = "50000000-0000-4000-8000-000000000001";
const BELEZA_CAES = "50000000-0000-4000-8000-000000000002";
const BELEZA_GATOS = "50000000-0000-4000-8000-000000000003";
const PARA_CAES = "50000000-0000-4000-8000-000000000004";
const SHAMPOOS = "50000000-0000-4000-8000-000000000005";

function categorias(): CategoriaAdmin[] {
  return [
    {
      id: CAES,
      nome: "Cães",
      ordem: 1,
      quantidade_produtos: 2,
      subcategorias: [
        {
          id: RACAO_CAES,
          nome: "Ração",
          ligadas_ids: [PARA_CAES],
          quantidade_produtos: 1,
        },
        {
          id: BELEZA_CAES,
          nome: "Beleza e Limpeza",
          ligadas_ids: [],
          quantidade_produtos: 0,
        },
      ],
    },
    {
      id: GATOS,
      nome: "Gatos",
      ordem: 2,
      quantidade_produtos: 0,
      subcategorias: [
        {
          id: BELEZA_GATOS,
          nome: "Beleza e Limpeza",
          ligadas_ids: [],
          quantidade_produtos: 0,
        },
      ],
    },
    {
      id: RACOES,
      nome: "Rações",
      ordem: 3,
      quantidade_produtos: 0,
      subcategorias: [
        {
          id: PARA_CAES,
          nome: "Ração para cães",
          ligadas_ids: [RACAO_CAES],
          quantidade_produtos: 0,
        },
      ],
    },
    {
      id: HIGIENE,
      nome: "Higiene",
      ordem: 4,
      quantidade_produtos: 0,
      subcategorias: [
        {
          id: SHAMPOOS,
          nome: "Shampoos e Condicionadores",
          ligadas_ids: [],
          quantidade_produtos: 0,
        },
      ],
    },
  ];
}

function simularApi(rotas: Record<string, Tratador | Tratador[]>) {
  const chamadas: { chave: string; corpo: unknown; cabecalhos: Headers }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entrada, init) => {
    const url = new URL(String(entrada), "http://localhost");
    const chave = `${init?.method ?? "GET"} ${url.pathname}`;
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    const cabecalhos = new Headers(init?.headers);
    chamadas.push({ chave, corpo, cabecalhos });
    const tratador = chave === "GET /api/admin/sessao" ? () => json(200, SESSAO) : rotas[chave];
    if (!tratador) throw new Error(`rota não simulada: ${chave}`);
    const proximo = Array.isArray(tratador)
      ? tratador.length > 1
        ? tratador.shift()
        : tratador[0]
      : tratador;
    if (!proximo) throw new Error(`fila vazia: ${chave}`);
    return proximo(corpo, cabecalhos);
  });
  return chamadas;
}

function abrir(caminho = "/dogmania-painel/categorias") {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/dogmania-painel/*" element={<AreaAdmin />} />
      </Routes>
    </MemoryRouter>,
  );
}

const cartao = (nome: string) => screen.getByRole("region", { name: nome });

describe("gestão de categorias (F03): navegação e estados", () => {
  it("o painel principal leva à gestão de categorias (RN-10)", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir("/dogmania-painel");
    const link = await screen.findByRole("link", {
      name: "Categorias e subcategorias",
    });
    expect(link).toHaveAttribute("href", "/dogmania-painel/categorias");
    await userEvent.click(link);
    expect(
      await screen.findByRole("heading", {
        name: "Categorias e subcategorias",
        level: 1,
      }),
    ).toBeInTheDocument();
  });

  it("mostra categorias, quantidades e as ligações pelo nome", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir();
    const caes = await screen.findByRole("region", { name: "Cães" });
    expect(within(caes).getByText("2 produtos vinculados")).toBeInTheDocument();
    const racao = within(caes).getByRole("listitem", { name: "Ração" });
    expect(racao).toHaveTextContent("1 produto vinculado");
    expect(racao).toHaveTextContent("Também aparece em: Rações › Ração para cães");
    expect(screen.getByRole("link", { name: "Voltar ao painel" })).toHaveAttribute(
      "href",
      "/dogmania-painel",
    );
  });

  it("carregando, depois o conteúdo", async () => {
    // A resposta só chega quando o teste mandar: o "carregando" não pode passar despercebido.
    let liberar: () => void = () => {};
    const resposta = new Promise<void>((r) => (liberar = r));
    simularApi({
      "GET /api/admin/categorias": async () => {
        await resposta;
        return json(200, categorias());
      },
    });
    abrir();
    expect(await screen.findByText("Carregando categorias…")).toBeInTheDocument();
    liberar();
    expect(await screen.findByRole("region", { name: "Gatos" })).toBeInTheDocument();
  });

  it("vazio é diferente de falha", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, []) });
    abrir();
    expect(await screen.findByText("Nenhuma categoria cadastrada.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nome da nova categoria")).toBeInTheDocument();
  });

  it("falha permite tentar de novo", async () => {
    simularApi({
      "GET /api/admin/categorias": [
        () => erro(500, "erro_interno", "Algo deu errado."),
        () => json(200, categorias()),
      ],
    });
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível carregar");
    await userEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("region", { name: "Cães" })).toBeInTheDocument();
  });

  it("indisponível não parece lista vazia", async () => {
    simularApi({
      "GET /api/admin/categorias": () => erro(503, "servico_indisponivel", "Fora."),
    });
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("fora do ar");
    expect(screen.queryByText("Nenhuma categoria cadastrada.")).not.toBeInTheDocument();
  });

  it("sessão perdida ao carregar volta ao login", async () => {
    simularApi({
      "GET /api/admin/categorias": () => erro(401, "nao_autenticado", "Entre."),
    });
    abrir();
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Cães" })).not.toBeInTheDocument();
  });
});

describe("gestão de categorias (F03): categorias", () => {
  it("cria e só mostra depois da confirmação do servidor (RN-37)", async () => {
    let liberar: (r: Response) => void = () => {};
    const repteis = {
      id: "novo",
      nome: "Répteis",
      ordem: 5,
      quantidade_produtos: 0,
      subcategorias: [],
    };
    const depois = [...categorias(), repteis];
    const chamadas = simularApi({
      "GET /api/admin/categorias": [() => json(200, categorias()), () => json(200, depois)],
      "POST /api/admin/categorias": () => new Promise<Response>((r) => (liberar = r)),
    });
    abrir();
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText("Nome da nova categoria"), "  Répteis ");
    await usuario.click(screen.getByRole("button", { name: "Criar categoria" }));
    expect(screen.getByRole("button", { name: "Criando…" })).toBeDisabled();
    expect(screen.queryByRole("region", { name: "Répteis" })).not.toBeInTheDocument();
    liberar(json(201, repteis));
    expect(await screen.findByRole("region", { name: "Répteis" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent('Categoria "Répteis" criada.');
    const post = chamadas.find((c) => c.chave === "POST /api/admin/categorias");
    expect(post?.corpo).toEqual({ nome: "Répteis" });
    expect(post?.cabecalhos.get("X-CSRF-Token")).toBe("csrf-123");
  });

  it("valida na tela antes de enviar: Todos e vazio", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
    });
    abrir();
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole("button", { name: "Criar categoria" }));
    expect(screen.getByText("Informe o nome.")).toBeInTheDocument();
    await usuario.type(screen.getByLabelText("Nome da nova categoria"), "todos");
    await usuario.click(screen.getByRole("button", { name: "Criar categoria" }));
    expect(screen.getByText('"Todos" é reservado para o filtro do catálogo.')).toBeInTheDocument();
    expect(chamadas.some((c) => c.chave === "POST /api/admin/categorias")).toBe(false);
  });

  it("nome repetido mostra a mensagem do servidor e não confirma", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/categorias": () =>
        erro(409, "categoria_duplicada", "Já existe uma categoria com esse nome."),
    });
    abrir();
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText("Nome da nova categoria"), "gatos");
    await usuario.click(screen.getByRole("button", { name: "Criar categoria" }));
    expect(await screen.findByText("Já existe uma categoria com esse nome.")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("erro de campo do servidor aparece no campo", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/categorias": () =>
        erro(422, "dados_invalidos", "Confira.", [{ campo: "nome", mensagem: "nome inválido" }]),
    });
    abrir();
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText("Nome da nova categoria"), "Aves");
    await usuario.click(screen.getByRole("button", { name: "Criar categoria" }));
    expect(await screen.findByText("nome inválido")).toBeInTheDocument();
    expect(screen.getByLabelText("Nome da nova categoria")).toHaveAttribute("aria-invalid", "true");
  });

  it("renomeia e cancela sem enviar", async () => {
    const renomeada = categorias().map((c) => (c.id === CAES ? { ...c, nome: "Cachorros" } : c));
    const cachorros = renomeada[0];
    const chamadas = simularApi({
      "GET /api/admin/categorias": [() => json(200, categorias()), () => json(200, renomeada)],
      [`PUT /api/admin/categorias/${CAES}`]: () => json(200, cachorros),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Cães" });
    await usuario.click(within(cartao("Cães")).getByRole("button", { name: "Renomear Cães" }));
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(chamadas.some((c) => c.chave.startsWith("PUT"))).toBe(false);
    await usuario.click(within(cartao("Cães")).getByRole("button", { name: "Renomear Cães" }));
    const campo = screen.getByLabelText("Novo nome de Cães");
    await usuario.clear(campo);
    await usuario.type(campo, "Cachorros");
    await usuario.click(screen.getByRole("button", { name: "Salvar nome" }));
    expect(await screen.findByRole("region", { name: "Cachorros" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent('Categoria renomeada para "Cachorros".');
  });

  it("categoria que outra pessoa excluiu: avisa e atualiza a lista", async () => {
    const semCaes = categorias().slice(1);
    simularApi({
      "GET /api/admin/categorias": [() => json(200, categorias()), () => json(200, semCaes)],
      [`PUT /api/admin/categorias/${CAES}`]: () => erro(404, "nao_encontrado", "Não encontrado."),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Cães" });
    await usuario.click(within(cartao("Cães")).getByRole("button", { name: "Renomear Cães" }));
    await usuario.click(screen.getByRole("button", { name: "Salvar nome" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("não existe mais");
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Cães" })).not.toBeInTheDocument(),
    );
  });

  it("com produtos, informa quantos e não oferece excluir", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Cães" });
    await usuario.click(within(cartao("Cães")).getByRole("button", { name: "Excluir Cães" }));
    const aviso = screen.getByRole("alertdialog", {
      name: "Excluir a categoria Cães",
    });
    expect(aviso).toHaveTextContent("2 produtos vinculados");
    expect(aviso).toHaveTextContent("Mova os produtos para outra categoria");
    expect(within(aviso).queryByRole("button", { name: "Confirmar exclusão" })).toBeNull();
    expect(chamadas.some((c) => c.chave.startsWith("DELETE"))).toBe(false);
  });

  it("exclui depois de confirmar; cancelar mantém", async () => {
    const semGatos = categorias().filter((c) => c.id !== GATOS);
    const chamadas = simularApi({
      "GET /api/admin/categorias": [() => json(200, categorias()), () => json(200, semGatos)],
      [`DELETE /api/admin/categorias/${GATOS}`]: semCorpo,
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Gatos" });
    await usuario.click(within(cartao("Gatos")).getByRole("button", { name: "Excluir Gatos" }));
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(chamadas.some((c) => c.chave.startsWith("DELETE"))).toBe(false);
    await usuario.click(within(cartao("Gatos")).getByRole("button", { name: "Excluir Gatos" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar exclusão" }));
    expect(await screen.findByRole("status")).toHaveTextContent('Categoria "Gatos" excluída.');
    expect(screen.queryByRole("region", { name: "Gatos" })).not.toBeInTheDocument();
  });

  it("409 do servidor na exclusão mostra a quantidade atual", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`DELETE /api/admin/categorias/${GATOS}`]: () =>
        erro(409, "categoria_com_produtos", "A categoria tem 3 produtos vinculados."),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Gatos" });
    await usuario.click(within(cartao("Gatos")).getByRole("button", { name: "Excluir Gatos" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar exclusão" }));
    expect(await screen.findByText("A categoria tem 3 produtos vinculados.")).toBeInTheDocument();
  });

  it("401 numa escrita volta ao login", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`DELETE /api/admin/categorias/${GATOS}`]: () => erro(401, "nao_autenticado", "Entre."),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Gatos" });
    await usuario.click(within(cartao("Gatos")).getByRole("button", { name: "Excluir Gatos" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar exclusão" }));
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeInTheDocument();
  });

  it("serviço fora do ar ao salvar: avisa que nada foi alterado", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/categorias": () => erro(503, "servico_indisponivel", "Fora."),
    });
    abrir();
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText("Nome da nova categoria"), "Aves");
    await usuario.click(screen.getByRole("button", { name: "Criar categoria" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nada foi alterado");
  });
});

describe("gestão de categorias (F03): subcategorias e ligações (RN-12)", () => {
  it("edita o nome e marca várias ligações", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`PUT /api/admin/categorias/${HIGIENE}/subcategorias/${SHAMPOOS}`]: (corpo) =>
        json(200, {
          id: SHAMPOOS,
          quantidade_produtos: 0,
          ...(corpo as object),
        }),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Higiene" });
    await usuario.click(screen.getByRole("button", { name: "Editar Shampoos e Condicionadores" }));
    const formulario = screen.getByRole("form", {
      name: "Editar subcategoria",
    });
    const ligacoes = within(formulario).getByRole("group", {
      name: /Também aparece em/,
    });
    expect(within(ligacoes).queryByLabelText("Higiene › Shampoos e Condicionadores")).toBeNull();
    await usuario.click(within(ligacoes).getByLabelText("Cães › Beleza e Limpeza"));
    await usuario.click(within(ligacoes).getByLabelText("Gatos › Beleza e Limpeza"));
    expect(ligacoes).toHaveTextContent("2 de 50 marcadas");
    await usuario.click(within(formulario).getByRole("button", { name: "Salvar subcategoria" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Subcategoria salva.");
    const put = chamadas.find((c) => c.chave.startsWith("PUT"));
    expect(put?.corpo).toEqual({
      nome: "Shampoos e Condicionadores",
      ligadas_ids: [BELEZA_CAES, BELEZA_GATOS],
    });
  });

  it("filtra as opções de ligação pelo nome", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Higiene" });
    await usuario.click(screen.getByRole("button", { name: "Editar Shampoos e Condicionadores" }));
    await usuario.type(screen.getByLabelText("Filtrar subcategorias"), "ração");
    expect(screen.getByLabelText("Cães › Ração")).toBeInTheDocument();
    expect(screen.queryByLabelText("Cães › Beleza e Limpeza")).toBeNull();
  });

  it("cria subcategoria na categoria escolhida, já com a ligação existente desmarcável", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`POST /api/admin/categorias/${CAES}/subcategorias`]: () =>
        json(201, {
          id: "nova",
          nome: "Mochilas",
          ligadas_ids: [],
          quantidade_produtos: 0,
        }),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Cães" });
    await usuario.click(
      within(cartao("Cães")).getByRole("button", {
        name: "Nova subcategoria em Cães",
      }),
    );
    const formulario = screen.getByRole("form", { name: "Nova subcategoria" });
    await usuario.type(within(formulario).getByLabelText("Nome da subcategoria"), "Mochilas");
    await usuario.click(within(formulario).getByRole("button", { name: "Salvar subcategoria" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Subcategoria salva.");
    const post = chamadas.find((c) => c.chave.startsWith("POST /api/admin/categorias/"));
    expect(post?.corpo).toEqual({ nome: "Mochilas", ligadas_ids: [] });
  });

  it("edição mostra as ligações atuais marcadas e permite desfazer", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`PUT /api/admin/categorias/${CAES}/subcategorias/${RACAO_CAES}`]: (corpo) =>
        json(200, {
          id: RACAO_CAES,
          quantidade_produtos: 1,
          ...(corpo as object),
        }),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Cães" });
    await usuario.click(screen.getByRole("button", { name: "Editar Ração" }));
    const ligada = screen.getByLabelText("Rações › Ração para cães");
    expect(ligada).toBeChecked();
    await usuario.click(ligada);
    await usuario.click(screen.getByRole("button", { name: "Salvar subcategoria" }));
    await screen.findByRole("status");
    expect(chamadas.find((c) => c.chave.startsWith("PUT"))?.corpo).toEqual({
      nome: "Ração",
      ligadas_ids: [],
    });
  });

  it("subcategoria com produtos: informa quantos e pede para mover", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Cães" });
    await usuario.click(screen.getByRole("button", { name: "Excluir Ração" }));
    const aviso = screen.getByRole("alertdialog", {
      name: "Excluir a subcategoria Ração",
    });
    expect(aviso).toHaveTextContent("1 produto vinculado");
    expect(aviso).toHaveTextContent("Mova os produtos para outra subcategoria");
    expect(within(aviso).queryByRole("button", { name: "Confirmar exclusão" })).toBeNull();
  });

  it("exclui subcategoria sem produtos avisando que as ligações são desfeitas", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`DELETE /api/admin/categorias/${RACOES}/subcategorias/${PARA_CAES}`]: semCorpo,
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Rações" });
    await usuario.click(screen.getByRole("button", { name: "Excluir Ração para cães" }));
    const aviso = screen.getByRole("alertdialog");
    expect(aviso).toHaveTextContent("1 ligação será desfeita");
    await usuario.click(within(aviso).getByRole("button", { name: "Confirmar exclusão" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      'Subcategoria "Ração para cães" excluída.',
    );
    expect(chamadas.some((c) => c.chave.startsWith("DELETE"))).toBe(true);
  });
});

describe("gestão de categorias (F03): revisão independente", () => {
  it("Enter no filtro de ligações não envia o formulário", async () => {
    const chamadas = simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Higiene" });
    await usuario.click(screen.getByRole("button", { name: "Editar Shampoos e Condicionadores" }));
    await usuario.type(screen.getByLabelText("Filtrar subcategorias"), "ração{Enter}");
    expect(chamadas.some((c) => c.chave.startsWith("PUT"))).toBe(false);
    expect(screen.getByRole("form", { name: "Editar subcategoria" })).toBeInTheDocument();
  });

  it("erro de ligações do servidor é anunciado e ligado ao grupo", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`PUT /api/admin/categorias/${HIGIENE}/subcategorias/${SHAMPOOS}`]: () =>
        erro(422, "dados_invalidos", "Confira.", [
          { campo: "ligadas_ids", mensagem: '"Ração" já tem 50 ligações; desfaça alguma antes.' },
        ]),
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Higiene" });
    await usuario.click(screen.getByRole("button", { name: "Editar Shampoos e Condicionadores" }));
    await usuario.click(screen.getByLabelText("Cães › Ração"));
    await usuario.click(screen.getByRole("button", { name: "Salvar subcategoria" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("já tem 50 ligações");
    const grupo = screen.getByRole("group", { name: /Também aparece em/ });
    expect(grupo.getAttribute("aria-describedby")?.split(" ")).toContain(alerta.id);
  });

  it("excluir categoria avisa que as subcategorias e as ligações delas vão junto", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Rações" });
    await usuario.click(within(cartao("Rações")).getByRole("button", { name: "Excluir Rações" }));
    const aviso = screen.getByRole("alertdialog", { name: "Excluir a categoria Rações" });
    expect(aviso).toHaveTextContent("1 subcategoria será excluída");
    expect(aviso).toHaveTextContent("1 ligação será desfeita");
  });

  it("depois de gravar, o foco vai para o aviso do resultado", async () => {
    const semGatos = categorias().filter((c) => c.id !== GATOS);
    simularApi({
      "GET /api/admin/categorias": [() => json(200, categorias()), () => json(200, semGatos)],
      [`DELETE /api/admin/categorias/${GATOS}`]: semCorpo,
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Gatos" });
    await usuario.click(within(cartao("Gatos")).getByRole("button", { name: "Excluir Gatos" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar exclusão" }));
    const status = await screen.findByText('Categoria "Gatos" excluída.');
    await waitFor(() => expect(status).toHaveFocus());
  });
});

describe("gestão de categorias (F03): auditoria de DoD", () => {
  it.each([
    ["POST", 502],
    ["PUT", 504],
  ])(
    "resultado incerto (%s %i): relê a lista, pede para conferir e não afirma sucesso",
    async (metodo, status) => {
      aviso.mockClear();
      const chamadas = simularApi({
        "GET /api/admin/categorias": () => json(200, categorias()),
        "POST /api/admin/categorias": () => erro(status, "erro", "Falha no caminho."),
        [`PUT /api/admin/categorias/${GATOS}`]: () => erro(status, "erro", "Falha no caminho."),
      });
      abrir();
      const usuario = userEvent.setup();
      await screen.findByRole("region", { name: "Gatos" });
      if (metodo === "POST") {
        await usuario.type(screen.getByLabelText("Nome da nova categoria"), "Répteis");
        await usuario.click(screen.getByRole("button", { name: "Criar categoria" }));
      } else {
        await usuario.click(
          within(cartao("Gatos")).getByRole("button", { name: "Renomear Gatos" }),
        );
        const campo = screen.getByLabelText("Novo nome de Gatos");
        await usuario.clear(campo);
        await usuario.type(campo, "Felinos");
        await usuario.click(screen.getByRole("button", { name: "Salvar nome" }));
      }
      expect(await screen.findByText(MENSAGEM_INCERTO)).toBeInTheDocument();
      await waitFor(() =>
        expect(chamadas.filter((c) => c.chave === "GET /api/admin/categorias")).toHaveLength(2),
      );
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(screen.queryByText(/criada\.|renomeada para/)).not.toBeInTheDocument();
      expect(aviso).not.toHaveBeenCalled();
    },
  );

  it("avisa as outras abas só depois de cada gravação confirmada (RF-COM-04)", async () => {
    aviso.mockClear();
    const nova = {
      id: "c0000000-0000-4000-8000-000000000009",
      nome: "Répteis",
      ordem: 5,
      quantidade_produtos: 0,
      subcategorias: [],
    };
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/categorias": () => json(201, nova),
      [`PUT /api/admin/categorias/${GATOS}`]: () =>
        json(200, { ...categorias()[1], nome: "Felinos" }),
      [`DELETE /api/admin/categorias/${GATOS}`]: semCorpo,
      [`POST /api/admin/categorias/${HIGIENE}/subcategorias`]: () =>
        erro(
          409,
          "subcategoria_duplicada",
          "Já existe uma subcategoria com esse nome nesta categoria.",
        ),
      [`PUT /api/admin/categorias/${HIGIENE}/subcategorias/${SHAMPOOS}`]: () =>
        json(200, { id: SHAMPOOS, nome: "Shampoos", ligadas_ids: [], quantidade_produtos: 0 }),
      [`DELETE /api/admin/categorias/${HIGIENE}/subcategorias/${SHAMPOOS}`]: semCorpo,
    });
    abrir();
    const usuario = userEvent.setup();
    await screen.findByRole("region", { name: "Gatos" });

    await usuario.type(screen.getByLabelText("Nome da nova categoria"), "Répteis");
    await usuario.click(screen.getByRole("button", { name: "Criar categoria" }));
    await screen.findByText('Categoria "Répteis" criada.');
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(aviso).toHaveBeenLastCalledWith("categorias");

    await usuario.click(within(cartao("Gatos")).getByRole("button", { name: "Renomear Gatos" }));
    const campo = screen.getByLabelText("Novo nome de Gatos");
    await usuario.clear(campo);
    await usuario.type(campo, "Felinos");
    await usuario.click(screen.getByRole("button", { name: "Salvar nome" }));
    await screen.findByText('Categoria renomeada para "Felinos".');
    expect(aviso).toHaveBeenCalledTimes(2);

    // Falha (409): nada foi gravado, nenhum aviso.
    await usuario.click(
      within(cartao("Higiene")).getByRole("button", { name: "Nova subcategoria em Higiene" }),
    );
    await usuario.type(screen.getByLabelText("Nome da subcategoria"), "Shampoos e Condicionadores");
    await usuario.click(screen.getByRole("button", { name: "Salvar subcategoria" }));
    await screen.findByText(/Já existe uma subcategoria/);
    expect(aviso).toHaveBeenCalledTimes(2);
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));

    await usuario.click(screen.getByRole("button", { name: "Editar Shampoos e Condicionadores" }));
    await usuario.click(screen.getByRole("button", { name: "Salvar subcategoria" }));
    await screen.findByText("Subcategoria salva.");
    expect(aviso).toHaveBeenCalledTimes(3);

    await usuario.click(screen.getByRole("button", { name: "Excluir Shampoos e Condicionadores" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar exclusão" }));
    await screen.findByText('Subcategoria "Shampoos e Condicionadores" excluída.');
    expect(aviso).toHaveBeenCalledTimes(4);

    await usuario.click(within(cartao("Gatos")).getByRole("button", { name: "Excluir Gatos" }));
    await usuario.click(screen.getByRole("button", { name: "Confirmar exclusão" }));
    await screen.findByText('Categoria "Gatos" excluída.');
    expect(aviso).toHaveBeenCalledTimes(5);
    expect(aviso.mock.calls.every(([tipo]) => tipo === "categorias")).toBe(true);
  });
});
