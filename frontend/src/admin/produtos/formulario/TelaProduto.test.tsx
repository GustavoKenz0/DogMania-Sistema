import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { avisarMudancaCatalogo } from "../../../sincronizacao/canalCatalogo";
import { AreaAdmin } from "../../AreaAdmin";
import {
  AREIA_GATOS,
  CAES,
  GATOS,
  PETISCOS_CAES,
  PRODUTO_ID,
  RACAO_CAES,
  XhrFalso,
  arquivoGif,
  arquivoPng,
  categorias,
  chamada,
  erro,
  instalarXhrFalso,
  json,
  produto,
  produtoDoCorpo,
  simularApi,
} from "./apoioTestes";

// RF-COM-04: o aviso entre abas é espionado; o resto do canal segue o real.
vi.mock("../../../sincronizacao/canalCatalogo", async (original) => ({
  ...(await original<typeof import("../../../sincronizacao/canalCatalogo")>()),
  avisarMudancaCatalogo: vi.fn(),
}));
const aviso = vi.mocked(avisarMudancaCatalogo);

const NOVO = "/dogmania-painel/produtos/novo";
const EDITAR = `/dogmania-painel/produtos/${PRODUTO_ID}/editar`;

/** Mostra onde a tela foi parar e o aviso levado ao painel (estado da navegação). */
function Local() {
  const local = useLocation();
  const estado = local.state as { aviso?: string } | null;
  return (
    <output data-testid="local">
      {local.pathname}|{estado?.aviso ?? ""}
    </output>
  );
}

function abrir(caminho: string) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/dogmania-painel/*" element={<AreaAdmin />} />
      </Routes>
      <Local />
    </MemoryRouter>,
  );
}

const CAMPO_FOTOS = "Escolher fotos (JPG, PNG ou WebP, até 5 MB cada)";
const CAMPO_ENDERECO = "Ou use o endereço de uma foto (HTTPS)";

const local = () => screen.getByTestId("local").textContent;

beforeEach(() => {
  aviso.mockClear();
  instalarXhrFalso();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function preencherValido(usuario = userEvent.setup()) {
  await usuario.type(await screen.findByLabelText("Nome do produto"), "  Ração Premium  ");
  await usuario.type(screen.getByLabelText("Descrição"), "Ração para cães adultos.");
  await usuario.type(screen.getByLabelText("Preço (R$)"), "1.234,50");
  await usuario.selectOptions(screen.getByLabelText("Categoria"), "Cães");
  await usuario.selectOptions(screen.getByLabelText("Subcategoria (opcional)"), "Ração");
  await usuario.type(screen.getByLabelText("Selo (opcional)"), "Oferta");
  await usuario.type(screen.getByLabelText(CAMPO_ENDERECO), "https://cdn.exemplo.com/racao.jpg{Enter}");
  return usuario;
}

describe("cadastro de produto (F09)", () => {
  it("mostra o formulário com as categorias na ordem do menu", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir(NOVO);
    const categoria = await screen.findByLabelText("Categoria");
    expect(screen.getByRole("heading", { name: "Novo produto", level: 1 })).toBeVisible();
    const opcoes = within(categoria).getAllByRole("option");
    expect(opcoes.map((o) => o.textContent)).toEqual(["Escolha a categoria", "Cães", "Gatos"]);
    expect(screen.getByLabelText("À venda")).toBeChecked();
    expect(screen.getByLabelText(CAMPO_FOTOS)).toHaveAttribute("multiple");
  });

  it("caminho feliz: POST com CSRF e Idempotency-Key, aviso e volta ao painel", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": (corpo) => json(201, produtoDoCorpo(corpo)),
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));

    await waitFor(() => expect(local()).toBe('/dogmania-painel|Produto "Ração Premium" cadastrado.'));
    const post = chamada(chamadas, "POST /api/admin/produtos");
    expect(post.cabecalhos.get("X-CSRF-Token")).toBe("csrf-123");
    expect(post.cabecalhos.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
    expect(post.corpo).toEqual({
      nome: "Ração Premium",
      descricao: "Ração para cães adultos.",
      preco: "1234.50",
      categoria_id: CAES,
      subcategoria_id: RACAO_CAES,
      selo: "Oferta",
      imagem: { tipo: "url", url: "https://cdn.exemplo.com/racao.jpg" },
      imagens_extras: [],
      disponibilidade: "a_venda",
    });
    expect(aviso).toHaveBeenCalledWith("produtos");
  });

  it("cadastrar já Sem estoque (RF-ADM-06)", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": (corpo) => json(201, produtoDoCorpo(corpo)),
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByLabelText("Sem estoque"));
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await waitFor(() => expect(local()).toMatch(/^\/dogmania-painel\|/));
    const post = chamada(chamadas, "POST /api/admin/produtos");
    expect((post.corpo as { disponibilidade: string }).disponibilidade).toBe("sem_estoque");
  });

  it("validação na tela: erro em cada campo, foco no primeiro e nenhum envio", async () => {
    const chamadas = simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir(NOVO);
    const usuario = userEvent.setup();
    await screen.findByLabelText("Nome do produto");
    await usuario.type(screen.getByLabelText("Preço (R$)"), "10,999");
    await usuario.type(screen.getByLabelText("Selo (opcional)"), "x".repeat(31));
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));

    const nome = screen.getByLabelText("Nome do produto");
    expect(nome).toHaveAttribute("aria-invalid", "true");
    expect(nome).toHaveAccessibleDescription("Informe o nome do produto.");
    expect(nome).toHaveFocus();
    expect(screen.getByLabelText("Descrição")).toHaveAccessibleDescription(
      expect.stringContaining("Informe a descrição do produto."),
    );
    expect(screen.getByLabelText("Preço (R$)")).toHaveAccessibleDescription(
      expect.stringContaining("O preço pode ter no máximo duas casas decimais."),
    );
    expect(screen.getByLabelText("Categoria")).toHaveAccessibleDescription("Escolha a categoria.");
    expect(screen.getByLabelText("Selo (opcional)")).toHaveAccessibleDescription(
      expect.stringContaining("O selo pode ter no máximo 30 caracteres."),
    );
    expect(screen.getByText("Escolha pelo menos uma foto do produto.")).toBeVisible();
    expect(chamadas.some((c) => c.chave === "POST /api/admin/produtos")).toBe(false);
  });

  it("trocar a categoria limpa a subcategoria e mostra só as opções novas (RN-11)", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir(NOVO);
    const usuario = userEvent.setup();
    await usuario.selectOptions(await screen.findByLabelText("Categoria"), "Cães");
    const sub = screen.getByLabelText("Subcategoria (opcional)");
    await usuario.selectOptions(sub, "Petiscos e Ossos");
    expect(sub).toHaveValue(PETISCOS_CAES);
    await usuario.selectOptions(screen.getByLabelText("Categoria"), "Gatos");
    expect(sub).toHaveValue("");
    expect(within(sub).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Sem subcategoria",
      "Areias e Banheiros",
    ]);
    await usuario.selectOptions(sub, "Areias e Banheiros");
    expect(sub).toHaveValue(AREIA_GATOS);
    expect(screen.getByLabelText("Categoria")).toHaveValue(GATOS);
  });

  it("422 do servidor aparece no campo certo e conserva os dados", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": () =>
        erro(422, "dados_invalidos", "Confira os campos destacados.", [
          { campo: "preco", mensagem: "pode ser no máximo R$ 500.000,00." },
          { campo: "imagem.url", mensagem: "use um endereço HTTPS completo." },
        ]),
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    const preco = screen.getByLabelText("Preço (R$)");
    await waitFor(() => expect(preco).toHaveAttribute("aria-invalid", "true"));
    expect(preco).toHaveAccessibleDescription(
      expect.stringContaining("pode ser no máximo R$ 500.000,00."),
    );
    expect(screen.getByLabelText(CAMPO_FOTOS)).toHaveAccessibleDescription(
      expect.stringContaining("use um endereço HTTPS completo."),
    );
    expect(screen.getByLabelText("Nome do produto")).toHaveValue("  Ração Premium  ");
    expect(aviso).not.toHaveBeenCalled();
    expect(local()).toBe(`${NOVO}|`);
  });

  it("duplo clique envia um único POST e o botão fica desabilitado", async () => {
    let liberar: () => void = () => {};
    const resposta = new Promise<void>((r) => (liberar = r));
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": async (corpo) => {
        await resposta;
        return json(201, produtoDoCorpo(corpo));
      },
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    const botao = screen.getByRole("button", { name: "Cadastrar produto" });
    await usuario.dblClick(botao);
    expect(await screen.findByRole("button", { name: "Cadastrando…" })).toBeDisabled();
    liberar();
    await waitFor(() => expect(local()).toMatch(/^\/dogmania-painel\|/));
    expect(chamadas.filter((c) => c.chave === "POST /api/admin/produtos")).toHaveLength(1);
  });

  it("resultado incerto: não afirma sucesso e o reenvio usa a mesma Idempotency-Key (RNF-21)", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": [
        () => {
          throw new TypeError("Failed to fetch");
        },
        () => erro(504, "x", "Tempo esgotado."),
        (corpo) => json(201, produtoDoCorpo(corpo)),
      ],
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    const botao = screen.getByRole("button", { name: "Cadastrar produto" });
    await usuario.click(botao);
    expect(await screen.findByText(/Não foi possível confirmar se o produto foi cadastrado/)).toBeVisible();
    expect(aviso).not.toHaveBeenCalled();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await screen.findByText(/Não foi possível confirmar se o produto foi cadastrado/);
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await waitFor(() => expect(local()).toMatch(/^\/dogmania-painel\|/));
    const chaves = chamadas
      .filter((c) => c.chave === "POST /api/admin/produtos")
      .map((c) => c.cabecalhos.get("Idempotency-Key"));
    expect(chaves).toHaveLength(3);
    expect(new Set(chaves).size).toBe(1);
  });

  it("503 antes de gravar: diz que nada foi gravado e conserva os dados", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": () => erro(503, "servico_indisponivel", "Fora do ar."),
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível salvar agora. Nada foi gravado; tente de novo em instantes.",
    );
    expect(screen.getByLabelText("Descrição")).toHaveValue("Ração para cães adultos.");
  });

  it("403 (CSRF) e 409 mostram a mensagem sem afirmar sucesso", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": [
        () => erro(403, "csrf_invalido", "x"),
        () => erro(409, "regra", "A categoria escolhida não existe mais."),
      ],
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível confirmar a sua sessão. Recarregue a página e tente de novo.",
    );
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    expect(await screen.findByText("A categoria escolhida não existe mais.")).toBeVisible();
    expect(aviso).not.toHaveBeenCalled();
  });

  it("401 no envio volta ao login (RN-44)", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": () => erro(401, "nao_autenticado", "x"),
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeVisible();
    expect(screen.queryByLabelText("Nome do produto")).not.toBeInTheDocument();
  });

  it("401 ao ler as categorias volta ao login", async () => {
    simularApi({ "GET /api/admin/categorias": () => erro(401, "nao_autenticado", "x") });
    abrir(NOVO);
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeVisible();
  });

  it("categorias indisponíveis: estado indisponível com tentar de novo, sem formulário", async () => {
    simularApi({
      "GET /api/admin/categorias": [
        () => erro(503, "servico_indisponivel", "x"),
        () => json(200, categorias()),
      ],
    });
    abrir(NOVO);
    const tentar = await screen.findByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByLabelText("Nome do produto")).not.toBeInTheDocument();
    await userEvent.click(tentar);
    expect(await screen.findByLabelText("Nome do produto")).toBeVisible();
  });

  it("sem categorias cadastradas: orienta a criar uma antes", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, []) });
    abrir(NOVO);
    expect(await screen.findByText("Nenhuma categoria cadastrada.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Gerenciar categorias" })).toHaveAttribute(
      "href",
      "/dogmania-painel/categorias",
    );
  });
});

describe("sair com alterações não salvas", () => {
  it("sem mudanças, Cancelar volta direto ao painel", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir(NOVO);
    await userEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(local()).toBe("/dogmania-painel|");
  });

  it("com mudanças, pede confirmação; continuar editando mantém os dados", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir(NOVO);
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText("Nome do produto"), "Coleira");
    await usuario.click(screen.getByRole("button", { name: "Voltar ao painel" }));
    const dialogo = screen.getByRole("alertdialog", { name: "Descartar as alterações?" });
    expect(within(dialogo).getByRole("button", { name: "Continuar editando" })).toHaveFocus();
    await usuario.click(within(dialogo).getByRole("button", { name: "Continuar editando" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Nome do produto")).toHaveValue("Coleira");
    expect(local()).toBe(`${NOVO}|`);

    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    await usuario.click(screen.getByRole("button", { name: "Descartar e sair" }));
    expect(local()).toBe("/dogmania-painel|");
  });

  it("fechar a aba com mudanças pede a confirmação do navegador", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir(NOVO);
    const evento = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    await screen.findByLabelText("Nome do produto");
    expect(evento()).toBe(false);
    await userEvent.type(screen.getByLabelText("Nome do produto"), "x");
    expect(evento()).toBe(true);
  });
});

describe("fotos do produto (F13, RN-14, ADR-013)", () => {
  const enviada = (n: number) => ({ chave: `produtos/${n}.webp`, url: `/imagens/produtos/${n}.webp` });
  const envio = async (n: number) => {
    await waitFor(() => expect(XhrFalso.todos).toHaveLength(n));
    return XhrFalso.ultimo;
  };
  const miniaturas = () => within(screen.getByRole("list", { name: "Fotos escolhidas" })).getAllByRole("listitem");

  async function abrirNovo() {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      "POST /api/admin/produtos": (corpo) => json(201, produtoDoCorpo(corpo)),
    });
    abrir(NOVO);
    const usuario = userEvent.setup();
    const campo = await screen.findByLabelText(CAMPO_FOTOS);
    return { chamadas, usuario, campo };
  }

  async function preencherTextos(usuario: ReturnType<typeof userEvent.setup>) {
    await usuario.type(screen.getByLabelText("Nome do produto"), "Ração");
    await usuario.type(screen.getByLabelText("Descrição"), "Boa.");
    await usuario.type(screen.getByLabelText("Preço (R$)"), "10");
    await usuario.selectOptions(screen.getByLabelText("Categoria"), "Cães");
  }

  it("escolher já envia, uma por vez, e o produto leva todas em ordem", async () => {
    const { chamadas, usuario, campo } = await abrirNovo();
    await preencherTextos(usuario);
    await usuario.upload(campo, [arquivoPng("a.png"), arquivoPng("b.png")]);
    const primeiro = await envio(1);
    expect(primeiro.url).toBe("/api/admin/imagens");
    expect(primeiro.cabecalhos["X-CSRF-Token"]).toBe("csrf-123");
    expect(screen.queryByRole("button", { name: "Enviar imagem" })).not.toBeInTheDocument();
    primeiro.progresso(40, 100);
    const barra = await screen.findByRole("progressbar", { name: "Envio da foto 1" });
    await waitFor(() => expect(barra).toHaveAttribute("value", "40"));
    expect(screen.getByAltText("Prévia da foto 1").getAttribute("src")).toMatch(/^data:image\/png;base64,/);
    expect(screen.getByText("Na fila…")).toBeVisible();

    // Salvar no meio do envio é recusado (RN-05).
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    expect(screen.getByText("Aguarde o envio das fotos terminar.")).toBeVisible();
    expect(chamadas.some((c) => c.chave === "POST /api/admin/produtos")).toBe(false);

    primeiro.responder(201, enviada(1));
    (await envio(2)).responder(201, enviada(2));
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    expect(screen.queryByText("Aguarde o envio das fotos terminar.")).not.toBeInTheDocument();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await waitFor(() => expect(local()).toMatch(/^\/dogmania-painel\|/));
    expect(chamada(chamadas, "POST /api/admin/produtos").corpo).toMatchObject({
      imagem: { tipo: "arquivo", chave: "produtos/1.webp" },
      imagens_extras: [{ tipo: "arquivo", chave: "produtos/2.webp" }],
    });
  });

  it("salvar ou sair enquanto os arquivos são conferidos não perde nem envia fotos", async () => {
    const { chamadas, usuario, campo } = await abrirNovo();
    await preencherTextos(usuario);
    fireEvent.change(campo, { target: { files: [arquivoPng("a.png")] } });
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    expect(screen.getByText("Aguarde o envio das fotos terminar.")).toBeVisible();
    await envio(1);
    fireEvent.change(campo, { target: { files: [arquivoPng("b.png")] } });
    cleanup();
    await new Promise((pronto) => setTimeout(pronto, 50));
    expect(XhrFalso.todos).toHaveLength(1);
    expect(XhrFalso.ultimo.abortado).toBe(true);
    expect(chamadas.some((c) => c.chave === "POST /api/admin/produtos")).toBe(false);
  });

  it("o X exclui a foto, cancela o envio e passa o foco adiante", async () => {
    const { usuario, campo } = await abrirNovo();
    await usuario.upload(campo, [arquivoPng("a.png"), arquivoPng("b.png")]);
    const primeiro = await envio(1);
    await usuario.click(screen.getByRole("button", { name: "Excluir foto 1" }));
    expect(primeiro.abortado).toBe(true);
    expect(miniaturas()).toHaveLength(1);
    // Na foto, não no X dela: segurar Enter não apaga em cadeia.
    expect(miniaturas()[0]).toHaveFocus();
    (await envio(2)).responder(201, enviada(2)); // a outra segue
    expect(await screen.findByText("Principal")).toBeVisible();
    await usuario.click(screen.getByRole("button", { name: "Excluir foto 1" }));
    expect(campo).toHaveFocus();
    expect(screen.queryByRole("list", { name: "Fotos escolhidas" })).not.toBeInTheDocument();
  });

  it("excluir uma foto que espera na fila não a envia", async () => {
    const { usuario, campo } = await abrirNovo();
    await usuario.upload(campo, [arquivoPng("a.png"), arquivoPng("b.png"), arquivoPng("c.png")]);
    const primeiro = await envio(1);
    await usuario.click(screen.getByRole("button", { name: "Excluir foto 2" }));
    primeiro.responder(201, enviada(1));
    const segundo = await envio(2);
    expect(((segundo.corpo as FormData).get("arquivo") as File).name).toBe("c.png");
  });

  it("no máximo 6 fotos: envia as que cabem e avisa das outras", async () => {
    const { usuario, campo } = await abrirNovo();
    await usuario.upload(campo, Array.from({ length: 8 }, (_, i) => arquivoPng(`${i}.png`)));
    expect(await screen.findByText("O produto aceita até 6 fotos: 2 ficaram de fora.")).toBeVisible();
    expect(miniaturas()).toHaveLength(6);
    await usuario.upload(campo, arquivoPng("mais.png"));
    expect(await screen.findByText("O produto aceita até 6 fotos: 1 ficou de fora.")).toBeVisible();
    await usuario.type(screen.getByLabelText(CAMPO_ENDERECO), "https://a.com/b.png{Enter}");
    expect(screen.getByText(/Exclua uma para adicionar outra\.$/, { selector: ".campo__erro" })).toBeVisible();
    expect(miniaturas()).toHaveLength(6);
  });

  it("duas escolhas seguidas, sem esperar a primeira, respeitam o limite de 6", async () => {
    const { campo } = await abrirNovo();
    const quatro = (n: string) => [1, 2, 3, 4].map((i) => arquivoPng(`${n}${i}.png`));
    fireEvent.change(campo, { target: { files: quatro("a") } });
    fireEvent.change(campo, { target: { files: quatro("b") } });
    expect(await screen.findByText("O produto aceita até 6 fotos: 2 ficaram de fora.")).toBeVisible();
    expect(miniaturas()).toHaveLength(6);
  });

  it("arquivo recusado na tela não impede os bons", async () => {
    const { usuario, campo } = await abrirNovo();
    fireEvent.change(campo, {
      target: { files: [arquivoGif(), arquivoPng("grande.png", 5 * 1024 * 1024 + 1), arquivoPng("boa.png")] },
    });
    expect(await screen.findByText("anima.gif: Use uma imagem JPG, PNG ou WebP.")).toBeVisible();
    expect(screen.getByText("grande.png: O arquivo passa de 5 MB. Escolha uma imagem menor.")).toBeVisible();
    expect(miniaturas()).toHaveLength(1);
    await envio(1);
    await usuario.click(screen.getByRole("button", { name: "Excluir foto 1" }));
    expect(screen.queryByText(/anima\.gif/)).not.toBeInTheDocument();
  });

  it.each([
    [413, "O arquivo passa de 5 MB. Escolha uma imagem menor."],
    [422, "O arquivo não é uma imagem válida."],
    [501, "O envio de imagens não está disponível agora. Use um endereço HTTPS."],
    [503, "O envio de imagens não está disponível agora. Use um endereço HTTPS."],
  ])("falha %i só na foto, com tentar de novo", async (status, mensagem) => {
    const { usuario, campo } = await abrirNovo();
    await preencherTextos(usuario);
    await usuario.upload(campo, [arquivoPng("a.png"), arquivoPng("b.png")]);
    (await envio(1)).responder(status, {
      codigo: "x",
      mensagem: status === 422 ? "O arquivo não é uma imagem válida." : "x",
      campos: [],
    });
    expect(await screen.findByText(mensagem)).toBeVisible();
    (await envio(2)).responder(201, enviada(2));
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    expect(screen.getByText("Uma foto não foi enviada. Tente de novo ou exclua essa foto.")).toBeVisible();
    expect(screen.getByLabelText("Nome do produto")).toHaveValue("Ração");
    await usuario.click(screen.getByRole("button", { name: "Tentar de novo a foto 1" }));
    (await envio(3)).responder(201, enviada(1));
    await waitFor(() => expect(screen.queryByText(mensagem)).not.toBeInTheDocument());
    expect(screen.getByText("Principal")).toBeVisible();
  });

  it("401 no envio volta ao login", async () => {
    const { usuario, campo } = await abrirNovo();
    await usuario.upload(campo, arquivoPng());
    (await envio(1)).responder(401, { codigo: "nao_autenticado", mensagem: "x", campos: [] });
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeVisible();
  });

  it("tempo esgotado no envio tem mensagem própria", async () => {
    const { usuario, campo } = await abrirNovo();
    await usuario.upload(campo, arquivoPng());
    (await envio(1)).expirar();
    expect(await screen.findByText(/O envio da imagem demorou demais/)).toBeVisible();
  });

  it("endereço HTTPS vira miniatura sem Referer; inseguro, com senha ou repetido é recusado", async () => {
    const { usuario } = await abrirNovo();
    const campo = screen.getByLabelText(CAMPO_ENDERECO);
    const adicionar = screen.getByRole("button", { name: "Adicionar endereço" });
    for (const ruim of ["javascript:alert(1)", "http://cdn.exemplo.com/a.jpg", "https://u:s@cdn.exemplo.com/a.jpg"]) {
      await usuario.clear(campo);
      await usuario.type(campo, ruim);
      await usuario.click(adicionar);
      expect(campo).toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByAltText("Prévia da foto 1")).not.toBeInTheDocument();
    }
    await usuario.clear(campo);
    await usuario.type(campo, "https://cdn.exemplo.com/a.jpg");
    // Endereço digitado e esquecido: salvar avisa em vez de perder a foto.
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    expect(screen.getByText(/Clique em “Adicionar endereço”/)).toBeVisible();
    await usuario.click(adicionar);
    const previa = screen.getByAltText("Prévia da foto 1");
    expect(previa).toHaveAttribute("src", "https://cdn.exemplo.com/a.jpg");
    expect(previa).toHaveAttribute("referrerpolicy", "no-referrer");
    await usuario.type(campo, "https://cdn.exemplo.com/a.jpg{Enter}");
    expect(screen.getByText("Este endereço já está nas fotos.")).toBeVisible();
    fireEvent.error(previa);
    expect(await screen.findByText("A prévia não carregou. Confira o endereço.")).toBeVisible();
  });

  it("edição: troca a principal, exclui e só grava ao salvar", async () => {
    const extra = (n: number) => ({ tipo: "arquivo" as const, chave: `produtos/${n}.webp` });
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () =>
        json(200, produto({ imagens_extras: [extra(2), extra(3)], fotos_extras: ["/imagens/2.webp", "/imagens/3.webp"] })),
      [`PUT /api/admin/produtos/${PRODUTO_ID}`]: (corpo) => json(200, produtoDoCorpo(corpo)),
    });
    abrir(EDITAR);
    const usuario = userEvent.setup();
    await usuario.click(await screen.findByRole("button", { name: "Tornar principal a foto 3" }));
    expect(screen.getByAltText("Prévia da foto 1")).toHaveAttribute("src", "/imagens/3.webp");
    await usuario.click(screen.getByRole("button", { name: "Excluir foto 2" }));
    expect(chamadas.some((c) => c.chave.startsWith("PUT"))).toBe(false);
    await usuario.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(local()).toMatch(/^\/dogmania-painel\|/));
    expect(chamada(chamadas, `PUT /api/admin/produtos/${PRODUTO_ID}`).corpo).toMatchObject({
      imagem: extra(3),
      imagens_extras: [extra(2)],
    });
  });

  it("422 em uma foto extra aparece no campo das fotos", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
      [`PUT /api/admin/produtos/${PRODUTO_ID}`]: () =>
        erro(422, "dados_invalidos", "Confira.", [{ campo: "imagens_extras", mensagem: "foto 2: não existe mais." }]),
    });
    abrir(EDITAR);
    await userEvent.click(await screen.findByRole("button", { name: "Salvar alterações" }));
    expect(await screen.findByText("foto 2: não existe mais.")).toBeVisible();
    expect(screen.getByLabelText(CAMPO_FOTOS)).toHaveFocus();
  });
});

describe("edição de produto (F10)", () => {
  it("abre com os dados atuais e salva com PUT do produto inteiro", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
      [`PUT /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto({ preco: "149.90" })),
    });
    abrir(EDITAR);
    // O título também existe enquanto carrega: confere depois que o formulário chegou.
    expect(await screen.findByLabelText("Nome do produto")).toHaveValue("Ração Premium");
    expect(screen.getByRole("heading", { name: "Editar produto", level: 1 })).toBeVisible();
    expect(screen.getByLabelText("Preço (R$)")).toHaveValue("199,90");
    expect(screen.getByLabelText("Categoria")).toHaveValue(CAES);
    expect(screen.getByLabelText("Subcategoria (opcional)")).toHaveValue(RACAO_CAES);
    expect(screen.getByLabelText("Selo (opcional)")).toHaveValue("Oferta");
    expect(screen.getByAltText("Prévia da foto 1")).toHaveAttribute(
      "src",
      "/imagens/produtos/racao.webp",
    );
    // A disponibilidade é do F11 (lista): a edição não oferece a troca e a preserva.
    expect(screen.queryByLabelText("Sem estoque")).not.toBeInTheDocument();

    const usuario = userEvent.setup();
    const preco = screen.getByLabelText("Preço (R$)");
    await usuario.clear(preco);
    await usuario.type(preco, "149,90");
    await usuario.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() =>
      expect(local()).toBe('/dogmania-painel|Alterações em "Ração Premium" salvas.'),
    );
    const put = chamada(chamadas, `PUT /api/admin/produtos/${PRODUTO_ID}`);
    expect(put.cabecalhos.get("X-CSRF-Token")).toBe("csrf-123");
    expect(put.cabecalhos.get("Idempotency-Key")).toBeNull();
    expect(put.corpo).toEqual({
      nome: "Ração Premium",
      descricao: "Ração para cães adultos.",
      preco: "149.90",
      categoria_id: CAES,
      subcategoria_id: RACAO_CAES,
      selo: "Oferta",
      imagem: { tipo: "arquivo", chave: "produtos/racao.webp" },
      imagens_extras: [],
      disponibilidade: "sem_estoque",
    });
    expect(aviso).toHaveBeenCalledWith("produtos");
  });

  it("subcategoria legada é mostrada e preservada; escolher outra avisa a substituição (RN-11)", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () =>
        json(200, produto({ subcategoria: null, subcategoria_legada: "Rações Antigas" })),
      [`PUT /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
    });
    abrir(EDITAR);
    const nota = await screen.findByText(/Subcategoria antiga: Rações Antigas/);
    expect(nota).toHaveTextContent("fica mantida");
    const sub = screen.getByLabelText("Subcategoria (opcional)");
    expect(sub).toHaveValue("");
    expect(within(sub).getByRole("option", { name: "Manter a antiga (Rações Antigas)" })).toBeInTheDocument();

    const usuario = userEvent.setup();
    await usuario.selectOptions(sub, "Petiscos e Ossos");
    expect(screen.getByText(/será substituída por Petiscos e Ossos/)).toBeVisible();
    await usuario.selectOptions(sub, "Manter a antiga (Rações Antigas)");
    await usuario.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(local()).toMatch(/^\/dogmania-painel\|/));
    const put = chamada(chamadas, `PUT /api/admin/produtos/${PRODUTO_ID}`);
    expect((put.corpo as { subcategoria_id: unknown }).subcategoria_id).toBeNull();
  });

  it("404 na leitura mostra 'Produto não encontrado' com volta ao painel", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => erro(404, "nao_encontrado", "x"),
    });
    abrir(EDITAR);
    expect(
      await screen.findByRole("heading", { name: "Produto não encontrado", level: 1 }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Voltar ao painel" })).toHaveAttribute(
      "href",
      "/dogmania-painel",
    );
    expect(screen.queryByLabelText("Nome do produto")).not.toBeInTheDocument();
  });

  it("id que não é UUID: não encontrado sem pedir o produto", async () => {
    const chamadas = simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir("/dogmania-painel/produtos/..%2Fsessao/editar");
    expect(await screen.findByRole("heading", { name: "Produto não encontrado" })).toBeVisible();
    expect(chamadas.some((c) => c.chave.includes("/api/admin/produtos"))).toBe(false);
  });

  it("leitura indisponível: tentar de novo, nunca formulário vazio", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: [
        () => erro(503, "servico_indisponivel", "x"),
        () => json(200, produto()),
      ],
    });
    abrir(EDITAR);
    await userEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByLabelText("Nome do produto")).toHaveValue("Ração Premium");
  });

  it("401 na leitura volta ao login", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => erro(401, "nao_autenticado", "x"),
    });
    abrir(EDITAR);
    expect(await screen.findByText("Sua sessão expirou. Entre de novo.")).toBeVisible();
  });

  it("PUT 404: o produto não existe mais, sem afirmar que salvou", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
      [`PUT /api/admin/produtos/${PRODUTO_ID}`]: () => erro(404, "nao_encontrado", "x"),
    });
    abrir(EDITAR);
    await userEvent.click(await screen.findByRole("button", { name: "Salvar alterações" }));
    expect(
      await screen.findByText("Este produto não existe mais (outra pessoa pode tê-lo excluído)."),
    ).toBeVisible();
    expect(aviso).not.toHaveBeenCalled();
  });

  it("PUT incerto: conserva os dados e explica que pode salvar de novo", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
      [`PUT /api/admin/produtos/${PRODUTO_ID}`]: () => erro(502, "x", "x"),
    });
    abrir(EDITAR);
    const usuario = userEvent.setup();
    const nome = await screen.findByLabelText("Nome do produto");
    await usuario.clear(nome);
    await usuario.type(nome, "Ração Nova");
    await usuario.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(
      await screen.findByText(/Não foi possível confirmar se as alterações foram salvas/),
    ).toBeVisible();
    expect(nome).toHaveValue("Ração Nova");
    expect(aviso).not.toHaveBeenCalled();
    expect(local()).toBe(`${EDITAR}|`);
  });

  it("422 no PUT aparece no campo", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
      [`PUT /api/admin/produtos/${PRODUTO_ID}`]: () =>
        erro(422, "dados_invalidos", "Confira.", [
          { campo: "subcategoria_id", mensagem: "não pertence à categoria escolhida." },
        ]),
    });
    abrir(EDITAR);
    await userEvent.click(await screen.findByRole("button", { name: "Salvar alterações" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Subcategoria (opcional)")).toHaveAccessibleDescription(
        expect.stringContaining("não pertence à categoria escolhida."),
      ),
    );
  });
});

describe("revisão independente (B1, B2 e sugestões)", () => {
  const POST = "POST /api/admin/produtos";
  const chaves = (chamadas: ReturnType<typeof simularApi>) =>
    chamadas.filter((c) => c.chave === POST).map((c) => c.cabecalhos.get("Idempotency-Key"));

  it("B1: a ajuda do preço mostra o valor que será salvo", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir(NOVO);
    const preco = await screen.findByLabelText("Preço (R$)");
    await userEvent.type(preco, "199.999");
    expect(preco).toHaveAccessibleDescription(expect.stringContaining("Será salvo como R$ 199.999,00"));
    await userEvent.clear(preco);
    await userEvent.type(preco, "0.500");
    expect(preco).not.toHaveAccessibleDescription(expect.stringContaining("Será salvo como"));
  });

  it("B2: reenvio com dados alterados devolve o produto antigo → vai para a edição, sem sucesso", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [POST]: [
        () => {
          throw new TypeError("Failed to fetch");
        },
        // A mesma chave devolve o produto da 1ª tentativa (nome antigo).
        () => json(201, produto({ nome: "Ração Premium", preco: "1234.50", subcategoria: { id: RACAO_CAES, nome: "Ração" }, selo: "Oferta", disponibilidade: "a_venda", imagem: { tipo: "url", url: "https://cdn.exemplo.com/racao.jpg" } })),
      ],
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await screen.findByText(/Não foi possível confirmar se o produto foi cadastrado/);
    const nome = screen.getByLabelText("Nome do produto");
    await usuario.clear(nome);
    await usuario.type(nome, "Ração Premium Plus");
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));

    const mensagem = "O produto já tinha sido cadastrado na tentativa anterior com outros dados; confira e salve.";
    await waitFor(() => expect(local()).toBe(`/dogmania-painel/produtos/${PRODUTO_ID}/editar|${mensagem}`));
    expect(await screen.findByText(mensagem)).toBeVisible();
    expect(await screen.findByLabelText("Nome do produto")).toHaveValue("Ração Premium");
    expect(new Set(chaves(chamadas)).size).toBe(1);
    expect(aviso).toHaveBeenCalledWith("produtos");
  });

  it("a chave é reaproveitada depois de um 422", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [POST]: [
        () => erro(422, "dados_invalidos", "Confira.", [{ campo: "preco", mensagem: "inválido." }]),
        () => json(201, produto({ nome: "Ração Premium", preco: "1234.50", selo: "Oferta", disponibilidade: "a_venda", imagem: { tipo: "url", url: "https://cdn.exemplo.com/racao.jpg" } })),
      ],
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await waitFor(() => expect(screen.getByLabelText("Preço (R$)")).toHaveAttribute("aria-invalid", "true"));
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await waitFor(() => expect(local()).toBe('/dogmania-painel|Produto "Ração Premium" cadastrado.'));
    const lista = chaves(chamadas);
    expect(lista).toHaveLength(2);
    expect(lista[0]).toBe(lista[1]);
  });

  it("remontar a tela gera chave nova", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [POST]: () => erro(503, "servico_indisponivel", "x"),
    });
    const primeira = abrir(NOVO);
    let usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await screen.findByRole("alert");
    primeira.unmount();
    abrir(NOVO);
    usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await screen.findByRole("alert");
    const lista = chaves(chamadas);
    expect(lista).toHaveLength(2);
    expect(lista[0]).not.toBe(lista[1]);
  });

  it("422 só com campos conhecidos: sem mensagem geral, foco no primeiro campo com erro", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [POST]: () => erro(422, "dados_invalidos", "Confira.", [{ campo: "selo", mensagem: "muito longo." }, { campo: "preco", mensagem: "inválido." }]),
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await waitFor(() => expect(screen.getByLabelText("Preço (R$)")).toHaveFocus());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("422 em disponibilidade: grupo descrito pelo erro e foco no primeiro rádio", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [POST]: () => erro(422, "dados_invalidos", "Confira.", [{ campo: "disponibilidade", mensagem: "valor inválido." }]),
    });
    abrir(NOVO);
    const usuario = await preencherValido();
    await usuario.click(screen.getByRole("button", { name: "Cadastrar produto" }));
    await waitFor(() => expect(screen.getByLabelText("À venda")).toHaveFocus());
    expect(screen.getByRole("group", { name: "Estado ao cadastrar" })).toHaveAccessibleDescription("valor inválido.");
  });

  it("fechar a confirmação devolve o foco ao botão que a abriu", async () => {
    simularApi({ "GET /api/admin/categorias": () => json(200, categorias()) });
    abrir(NOVO);
    const usuario = userEvent.setup();
    await usuario.type(await screen.findByLabelText("Nome do produto"), "x");
    await usuario.click(screen.getByRole("button", { name: "Voltar ao painel" }));
    await usuario.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(screen.getByRole("button", { name: "Voltar ao painel" })).toHaveFocus();
    await usuario.click(screen.getByRole("button", { name: "Cancelar" }));
    await usuario.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
  });

  it("legada: trocar a categoria tira 'Manter a antiga' e avisa que ela deixa de valer", async () => {
    simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto({ subcategoria: null, subcategoria_legada: "Rações Antigas" })),
    });
    abrir(EDITAR);
    await screen.findByText(/Subcategoria antiga: Rações Antigas/);
    await userEvent.selectOptions(screen.getByLabelText("Categoria"), "Gatos");
    const sub = screen.getByLabelText("Subcategoria (opcional)");
    expect(within(sub).queryByRole("option", { name: /Manter a antiga/ })).not.toBeInTheDocument();
    expect(sub).toHaveAccessibleDescription("A subcategoria antiga (Rações Antigas) deixa de valer com a troca de categoria.");
  });

  it("subcategoria atual fora das opções da categoria é tratada como legada", async () => {
    const chamadas = simularApi({
      "GET /api/admin/categorias": () => json(200, categorias()),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto({ subcategoria: { id: "50000000-0000-4000-8000-000000000999", nome: "Sumida" } })),
      [`PUT /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
    });
    abrir(EDITAR);
    expect(await screen.findByText(/Subcategoria antiga: Sumida/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(local()).toMatch(/^\/dogmania-painel\|/));
    const put = chamada(chamadas, `PUT /api/admin/produtos/${PRODUTO_ID}`);
    expect((put.corpo as { subcategoria_id: unknown }).subcategoria_id).toBeNull();
  });

  it("404 nas categorias não vira 'Produto não encontrado'", async () => {
    simularApi({
      "GET /api/admin/categorias": () => erro(404, "nao_encontrado", "x"),
      [`GET /api/admin/produtos/${PRODUTO_ID}`]: () => json(200, produto()),
    });
    abrir(EDITAR);
    expect(await screen.findByRole("button", { name: "Tentar novamente" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Produto não encontrado" })).not.toBeInTheDocument();
  });
});
