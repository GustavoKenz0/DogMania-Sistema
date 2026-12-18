import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { avisarMudancaCatalogo } from "../../sincronizacao/canalCatalogo";
import {
  AREIA_GATOS,
  CAES,
  CATEGORIAS,
  GATOS,
  LOJA,
  RACAO_CAES,
  erro,
  json,
  simularApi,
} from "../../testes/apiPublicaSimulada";
import { Cabecalho } from "./Cabecalho";
import { ProvedorLoja } from "../layout/ProvedorLoja";

function Endereco() {
  const local = useLocation();
  return <output data-testid="endereco">{`${local.pathname}${local.search}`}</output>;
}

/** Aparelho com mouse de verdade e tela larga (S6): só aí a passagem do ponteiro abre o painel. */
function simularMouseETelaLarga(sim: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (consulta: string) =>
      ({
        matches: sim,
        media: consulta,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList,
  );
}

function abrir(caminho = "/", categorias: unknown = CATEGORIAS) {
  const api = simularApi({
    "GET /api/categorias": () => json(200, categorias),
    "GET /api/loja": () => json(200, LOJA),
  });
  render(
    <MemoryRouter initialEntries={[caminho]}>
      <Cabecalho />
      <main id="conteudo" tabIndex={-1}>
        <p>Conteúdo</p>
      </main>
      <Endereco />
    </MemoryRouter>,
    { wrapper: ProvedorLoja },
  );
  return api;
}

const endereco = () => screen.getByTestId("endereco").textContent;
const navegacao = () => screen.getByRole("navigation", { name: "Categorias" });

async function esperarCategorias() {
  return within(navegacao()).findByRole("link", { name: "Cães" });
}

describe("cabeçalho: marca, busca e contato (F02)", () => {
  it("logo oficial leva à página inicial", async () => {
    abrir();
    const marca = screen.getByRole("link", { name: /Dogmania Pet Shop/ });
    expect(marca).toHaveAttribute("href", "/");
    expect(within(marca).getByRole("img", { hidden: true })).toHaveAttribute("src", "/marca/logo-dogmania.webp");
    await esperarCategorias();
  });

  it("busca leva a /catalogo?busca=", async () => {
    abrir();
    const usuario = userEvent.setup();
    await usuario.type(screen.getByRole("searchbox", { name: "Buscar produtos" }), "coleira");
    await usuario.click(screen.getByRole("button", { name: "Buscar" }));
    expect(endereco()).toBe("/catalogo?busca=coleira");
  });

  it("busca vazia leva ao catálogo inteiro", async () => {
    abrir();
    await userEvent.click(screen.getByRole("button", { name: "Buscar" }));
    expect(endereco()).toBe("/catalogo");
  });

  it("no catálogo, a busca mantém categoria e subcategoria (RN-26) e começa com o termo do endereço", async () => {
    abrir(`/catalogo?busca=ra%C3%A7%C3%A3o&categoria=${CAES}&subcategoria=${RACAO_CAES}`);
    await esperarCategorias();
    const campo = screen.getByRole("searchbox", { name: "Buscar produtos" });
    expect(campo).toHaveValue("ração");
    const usuario = userEvent.setup();
    await usuario.clear(campo);
    await usuario.type(campo, "petisco{Enter}");
    expect(endereco()).toBe(`/catalogo?busca=petisco&categoria=${CAES}&subcategoria=${RACAO_CAES}`);
  });

  it("campo de busca limita a 100 caracteres (contrato)", () => {
    abrir();
    expect(screen.getByRole("searchbox", { name: "Buscar produtos" })).toHaveAttribute("maxlength", "100");
  });

  it("contato abre o WhatsApp da loja em nova aba, sem dar acesso à janela de origem", async () => {
    abrir();
    const contato = await screen.findByRole("link", { name: /WhatsApp/ });
    expect(contato).toHaveAttribute("href", LOJA.link_whatsapp);
    expect(contato).toHaveAttribute("target", "_blank");
    expect(contato).toHaveAttribute("rel", "noopener noreferrer");
  });
});

describe("menu de categorias (F02)", () => {
  it("mostra Todos e as categorias do cadastro, na ordem da API", async () => {
    abrir();
    await esperarCategorias();
    const nomes = within(navegacao())
      .getAllByRole("link")
      .filter((l) => !l.closest("[hidden]"))
      .map((l) => l.textContent);
    expect(nomes).toEqual(["Todos", "Cães", "Gatos"]);
  });

  it("categoria nova no cadastro aparece sem mudar o código", async () => {
    abrir("/", [...CATEGORIAS, { id: "99999999-9999-4999-8999-999999999999", nome: "Répteis", subcategorias: [] }]);
    expect(await within(navegacao()).findByRole("link", { name: "Répteis" })).toBeInTheDocument();
    expect(within(navegacao()).queryByRole("button", { name: "Subcategorias de Répteis" })).not.toBeInTheDocument();
  });

  it("clique na categoria sempre filtra o catálogo", async () => {
    abrir();
    await userEvent.click(await esperarCategorias());
    expect(endereco()).toBe(`/catalogo?categoria=${CAES}`);
  });

  it("Todos remove a categoria e preserva a busca; trocar de categoria descarta a subcategoria (RN-26)", async () => {
    abrir(`/catalogo?busca=coleira&categoria=${CAES}&subcategoria=${RACAO_CAES}`);
    await esperarCategorias();
    const nav = navegacao();
    expect(within(nav).getByRole("link", { name: "Gatos" })).toHaveAttribute(
      "href",
      `/catalogo?busca=coleira&categoria=${GATOS}`,
    );
    expect(within(nav).getByRole("link", { name: "Todos" })).toHaveAttribute("href", "/catalogo?busca=coleira");
  });

  it("marca a categoria atual do catálogo", async () => {
    abrir(`/catalogo?categoria=${CAES}`);
    expect(await esperarCategorias()).toHaveAttribute("aria-current", "page");
    expect(within(navegacao()).getByRole("link", { name: "Todos" })).not.toHaveAttribute("aria-current");
  });

  it("parâmetro inválido ou categoria excluída: nenhuma categoria aparece como atual", async () => {
    abrir(`/catalogo?categoria=abc`);
    await esperarCategorias();
    expect(within(navegacao()).getByRole("link", { name: "Todos" })).toHaveAttribute("aria-current", "page");
    expect(within(navegacao()).getByRole("link", { name: "Cães" })).not.toHaveAttribute("aria-current");
  });

  it("fora do catálogo, os links não levam busca", async () => {
    abrir("/produto/abc?busca=x");
    expect(await esperarCategorias()).toHaveAttribute("href", `/catalogo?categoria=${CAES}`);
  });

  it("toque ou clique no botão abre as subcategorias e escolher uma filtra e fecha", async () => {
    abrir();
    await esperarCategorias();
    const botao = screen.getByRole("button", { name: "Subcategorias de Cães" });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    const painel = document.getElementById(botao.getAttribute("aria-controls") ?? "");
    expect(painel).toBeVisible();
    await userEvent.click(within(painel as HTMLElement).getByRole("link", { name: "Ração" }));
    expect(endereco()).toBe(`/catalogo?categoria=${CAES}&subcategoria=${RACAO_CAES}`);
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById("conteudo")).toHaveFocus();
  });

  it("teclado: Seta para baixo abre e foca a primeira opção, setas percorrem, Escape fecha e devolve o foco", async () => {
    abrir();
    await esperarCategorias();
    const botao = screen.getByRole("button", { name: "Subcategorias de Cães" });
    botao.focus();
    const usuario = userEvent.setup();
    await usuario.keyboard("{ArrowDown}");
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Ração" })).toHaveFocus();
    await usuario.keyboard("{ArrowDown}");
    expect(screen.getByRole("link", { name: "Coleiras, Guias e Peitorais" })).toHaveFocus();
    await usuario.keyboard("{ArrowDown}");
    expect(screen.getByRole("link", { name: "Ração" })).toHaveFocus();
    await usuario.keyboard("{ArrowUp}");
    expect(screen.getByRole("link", { name: "Coleiras, Guias e Peitorais" })).toHaveFocus();
    await usuario.keyboard("{Escape}");
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(botao).toHaveFocus();
  });

  it("teclado: Enter e Espaço alternam o painel", async () => {
    abrir();
    await esperarCategorias();
    const botao = screen.getByRole("button", { name: "Subcategorias de Gatos" });
    botao.focus();
    const usuario = userEvent.setup();
    await usuario.keyboard("{Enter}");
    expect(botao).toHaveAttribute("aria-expanded", "true");
    await usuario.keyboard(" ");
    expect(botao).toHaveAttribute("aria-expanded", "false");
  });

  it("mouse: passar o ponteiro abre, escurece o fundo e sair fecha; toque não abre por passagem", async () => {
    simularMouseETelaLarga(true);
    abrir();
    const item = (await esperarCategorias()).closest("li") as HTMLElement;
    const botao = screen.getByRole("button", { name: "Subcategorias de Cães" });
    fireEvent.pointerEnter(item, { pointerType: "touch" });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    fireEvent.pointerEnter(item, { pointerType: "mouse" });
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("fundo-menu")).toHaveClass("navegacao__fundo--visivel");
    fireEvent.pointerLeave(item, { pointerType: "mouse" });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("fundo-menu")).not.toHaveClass("navegacao__fundo--visivel");
  });

  it("sem hover de verdade ou em tela estreita, passar o ponteiro não abre (S6)", async () => {
    simularMouseETelaLarga(false);
    abrir();
    const item = (await esperarCategorias()).closest("li") as HTMLElement;
    fireEvent.pointerEnter(item, { pointerType: "mouse" });
    expect(screen.getByRole("button", { name: "Subcategorias de Cães" })).toHaveAttribute("aria-expanded", "false");
  });

  it("Enter volta a alternar depois de um toque de mouse que não virou clique (S4)", async () => {
    abrir();
    await esperarCategorias();
    const botao = screen.getByRole("button", { name: "Subcategorias de Cães" });
    botao.focus();
    const usuario = userEvent.setup();
    await usuario.keyboard("{Enter}");
    expect(botao).toHaveAttribute("aria-expanded", "true");
    fireEvent.pointerDown(botao, { pointerType: "mouse" });
    await usuario.keyboard("{Enter}");
    expect(botao).toHaveAttribute("aria-expanded", "false");
  });

  it("Escape com o foco fora do item aberto fecha sem roubar o foco (S5)", async () => {
    simularMouseETelaLarga(true);
    abrir();
    const caes = await esperarCategorias();
    const gatos = within(navegacao()).getByRole("link", { name: "Gatos" });
    act(() => gatos.focus());
    fireEvent.pointerEnter(caes.closest("li") as HTMLElement, { pointerType: "mouse" });
    const botao = screen.getByRole("button", { name: "Subcategorias de Cães" });
    expect(botao).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(gatos, { key: "Escape" });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(gatos).toHaveFocus();
  });

  it("busca descarta categoria inexistente do endereço, como o menu (S8)", async () => {
    abrir("/catalogo?busca=x&categoria=99999999-9999-4999-8999-999999999999");
    await esperarCategorias();
    const campo = screen.getByRole("searchbox", { name: "Buscar produtos" });
    const usuario = userEvent.setup();
    await usuario.clear(campo);
    await usuario.type(campo, "y{Enter}");
    expect(endereco()).toBe("/catalogo?busca=y");
  });

  it("clique fora fecha", async () => {
    abrir();
    await esperarCategorias();
    const botao = screen.getByRole("button", { name: "Subcategorias de Cães" });
    await userEvent.click(botao);
    await userEvent.click(screen.getByText("Conteúdo"));
    expect(botao).toHaveAttribute("aria-expanded", "false");
  });

  it("clique no fundo escurecido fecha", async () => {
    abrir();
    await esperarCategorias();
    const botao = screen.getByRole("button", { name: "Subcategorias de Cães" });
    await userEvent.click(botao);
    fireEvent.pointerDown(screen.getByTestId("fundo-menu"));
    expect(botao).toHaveAttribute("aria-expanded", "false");
  });

  it("foco saindo do item fecha o painel", async () => {
    abrir();
    await esperarCategorias();
    const botao = screen.getByRole("button", { name: "Subcategorias de Cães" });
    await userEvent.click(botao);
    act(() => screen.getByRole("link", { name: "Gatos" }).focus());
    expect(botao).toHaveAttribute("aria-expanded", "false");
  });

  it("tela estreita: botão Categorias abre e fecha a lista; Escape fecha e devolve o foco", async () => {
    abrir();
    await esperarCategorias();
    const alternar = screen.getByRole("button", { name: "Categorias" });
    expect(alternar).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(alternar);
    expect(alternar).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("fundo-menu")).toHaveClass("navegacao__fundo--visivel");
    await userEvent.keyboard("{Escape}");
    expect(alternar).toHaveAttribute("aria-expanded", "false");
    expect(alternar).toHaveFocus();
  });

  it("nome de categoria com HTML aparece como texto", async () => {
    const malicioso = "<img src=x onerror=alert(1)>";
    abrir("/", [{ id: CAES, nome: malicioso, subcategorias: [] }]);
    expect(await within(navegacao()).findByRole("link", { name: malicioso })).toBeInTheDocument();
    expect(document.querySelector("img[src='x']")).toBeNull();
  });
});

describe("cabeçalho: estados e atualização (F17)", () => {
  it("categorias em falha: Todos continua funcionando e há nova tentativa", async () => {
    simularApi({
      "GET /api/categorias": [() => erro(500), () => json(200, CATEGORIAS)],
      "GET /api/loja": () => json(200, LOJA),
    });
    render(
      <MemoryRouter>
        <Cabecalho />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    const tentar = await screen.findByRole("button", { name: "Tentar carregar as categorias de novo" });
    expect(within(navegacao()).getByRole("link", { name: "Todos" })).toHaveAttribute("href", "/catalogo");
    await userEvent.click(tentar);
    expect(await within(navegacao()).findByRole("link", { name: "Gatos" })).toBeInTheDocument();
  });

  it("dados da loja em falha: o contato não aparece quebrado", async () => {
    simularApi({ "GET /api/categorias": () => json(200, CATEGORIAS), "GET /api/loja": () => erro(503) });
    render(
      <MemoryRouter>
        <Cabecalho />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    await within(navegacao()).findByRole("link", { name: "Cães" });
    await waitFor(() => expect(screen.queryByRole("link", { name: /WhatsApp/ })).not.toBeInTheDocument());
  });

  it("aviso de mudança de categorias recarrega o menu uma vez (RF-COM-04)", async () => {
    const api = abrir();
    await esperarCategorias();
    const antes = api.contar("GET /api/categorias");
    act(() => avisarMudancaCatalogo("categorias"));
    // S7: o menu atual continua na tela enquanto relê.
    expect(within(navegacao()).getByRole("link", { name: "Cães" })).toBeInTheDocument();
    await waitFor(() => expect(api.contar("GET /api/categorias")).toBe(antes + 1));
    act(() => avisarMudancaCatalogo("produtos"));
    expect(api.contar("GET /api/categorias")).toBe(antes + 1);
  });

  it("falha ao reler as categorias mantém o menu e avisa, com nova tentativa", async () => {
    simularApi({
      "GET /api/categorias": [() => json(200, CATEGORIAS), () => erro(503), () => json(200, CATEGORIAS)],
      "GET /api/loja": () => json(200, LOJA),
    });
    render(
      <MemoryRouter>
        <Cabecalho />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    await esperarCategorias();
    act(() => avisarMudancaCatalogo("categorias"));
    const tentar = await within(navegacao()).findByRole("button", {
      name: "Não foi possível atualizar as categorias. Tentar de novo",
    });
    expect(within(navegacao()).getByRole("link", { name: "Cães" })).toBeInTheDocument();
    await userEvent.click(tentar);
    await waitFor(() =>
      expect(within(navegacao()).queryByRole("button", { name: /Tentar de novo/ })).not.toBeInTheDocument(),
    );
    expect(within(navegacao()).getByRole("link", { name: "Cães" })).toBeInTheDocument();
  });

  it("subcategoria de Gatos é alcançável", async () => {
    abrir();
    await esperarCategorias();
    await userEvent.click(screen.getByRole("button", { name: "Subcategorias de Gatos" }));
    expect(screen.getByRole("link", { name: "Areias e Banheiros" })).toHaveAttribute(
      "href",
      `/catalogo?categoria=${GATOS}&subcategoria=${AREIA_GATOS}`,
    );
  });
});
