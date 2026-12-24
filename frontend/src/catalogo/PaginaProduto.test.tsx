import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LOJA, erro, json, produto, simularApi } from "../testes/apiPublicaSimulada";
import { CartaoProduto } from "./CartaoProduto";
import { PaginaProduto } from "./PaginaProduto";
import { ProvedorLoja } from "../componentes/layout/ProvedorLoja";

const ID = produto(1).id;
const DETALHE = {
  ...produto(1, { nome: "Ração Golden", preco: "1299.90", selo: "Promoção" }),
  subcategoria: { id: "33333333-3333-4333-8333-333333333333", nome: "Ração" },
  descricao: "Ração completa para cães adultos.",
  fotos_extras: [] as string[],
};
const NAO_ENCONTRADO = () =>
  json(404, { codigo: "nao_encontrado", mensagem: "Produto não encontrado.", campos: [] });

function abrir(caminho = `/produto/${ID}`) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <Routes>
        <Route path="/produto/:id" element={<PaginaProduto />} />
      </Routes>
    </MemoryRouter>,
    { wrapper: ProvedorLoja },
  );
}

function linkDoWhatsapp(nome = "Conversar no WhatsApp") {
  const link = screen.getByRole("link", { name: new RegExp(nome) });
  return { link, texto: new URL(link.getAttribute("href") ?? "").searchParams.get("text") ?? "" };
}

describe("cartão do produto (RN-27, RN-32)", () => {
  it("mostra imagem, nome, categoria, preço, selo e leva à página do produto", () => {
    render(
      <MemoryRouter>
        <CartaoProduto produto={{ ...produto(1, { nome: "Ração Golden", preco: "1299.90", selo: "Promoção" }) }} loja={LOJA} />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    const cartao = screen.getByRole("article");
    expect(within(cartao).getByRole("img", { name: "Ração Golden" })).toHaveAttribute(
      "src",
      "https://imagens.exemplo.com/p1.webp",
    );
    expect(within(cartao).getByRole("link", { name: /^Ração Golden/ })).toHaveAttribute(
      "href",
      `/produto/${ID}`,
    );
    expect(within(cartao).getByText("Cães")).toBeInTheDocument();
    expect(within(cartao).getByText("R$ 1.299,90")).toBeInTheDocument();
    expect(within(cartao).getByText("Promoção")).toBeInTheDocument();
    const { link, texto } = linkDoWhatsapp("WhatsApp");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(texto).toBe("Olá! Tenho interesse no produto Ração Golden (R$ 1.299,90). Ele está disponível?");
  });

  it("sem selo não mostra espaço do selo; sem dados da loja não mostra WhatsApp", () => {
    render(
      <MemoryRouter>
        <CartaoProduto produto={produto(2)} loja={null} />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    expect(screen.queryByText("Promoção")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).not.toBeInTheDocument();
  });

  it("imagem inválida na loja (endereço vazio) mostra o aviso sem pedir nada (ADR-008)", () => {
    render(
      <MemoryRouter>
        <CartaoProduto produto={{ ...produto(3), imagem_url: "" }} loja={LOJA} />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    expect(screen.queryByRole("img", { name: "Produto 3" })).not.toBeInTheDocument();
    expect(screen.getByText("Imagem indisponível")).toBeInTheDocument();
  });

  it("imagem que falha mostra aviso e o cartão continua utilizável", () => {
    render(
      <MemoryRouter>
        <CartaoProduto produto={produto(3)} loja={LOJA} />
      </MemoryRouter>,
      { wrapper: ProvedorLoja },
    );
    fireEvent.error(screen.getByRole("img", { name: "Produto 3" }));
    expect(screen.getByText("Imagem indisponível")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Produto 3/ })).toBeInTheDocument();
  });
});

describe("página do produto (RN-28, RN-29, RN-32)", () => {
  it("mostra os dados do produto À venda e o contato com a mensagem completa", async () => {
    simularApi({
      [`GET /api/produtos/${ID}`]: () => json(200, DETALHE),
      [`GET /api/produtos/${ID}/relacionados`]: () => json(200, []),
      "GET /api/loja": () => json(200, LOJA),
    });
    abrir();
    expect(await screen.findByRole("heading", { level: 1, name: "Ração Golden" })).toBeInTheDocument();
    expect(screen.getByText("Ração completa para cães adultos.")).toBeInTheDocument();
    expect(screen.getByText("R$ 1.299,90")).toBeInTheDocument();
    expect(screen.getByText("Promoção")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Cães" })).toHaveAttribute(
      "href",
      `/catalogo?categoria=${DETALHE.categoria.id}`,
    );
    expect(screen.getByText(/Ração$/)).toBeInTheDocument();
    const { texto } = await (async () => {
      await screen.findByRole("link", { name: /Conversar no WhatsApp/ });
      return linkDoWhatsapp();
    })();
    expect(texto).toContain("Ração Golden");
    expect(texto).toContain("Cães");
    expect(texto).toContain("R$ 1.299,90");
    expect(texto).toMatch(/entrega ou retirar na loja/);
    expect(texto).toMatch(/formas de pagamento/);
    expect(screen.getByText(/a loja confirma/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Produtos relacionados" })).not.toBeInTheDocument();
  });

  it("uma foto só: sem miniaturas; várias: miniaturas depois da principal, com troca (ADR-013)", async () => {
    const extras = ["https://imagens.exemplo.com/b.webp", "https://imagens.exemplo.com/c.webp"];
    simularApi({
      [`GET /api/produtos/${ID}`]: [
        () => json(200, DETALHE),
        () => json(200, { ...DETALHE, fotos_extras: extras }),
      ],
      [`GET /api/produtos/${ID}/relacionados`]: () => json(200, []),
      "GET /api/loja": () => json(200, LOJA),
    });
    const { unmount } = abrir();
    await screen.findByRole("heading", { level: 1, name: "Ração Golden" });
    expect(screen.queryByRole("list", { name: "Fotos do produto" })).not.toBeInTheDocument();
    unmount();

    abrir();
    const lista = await screen.findByRole("list", { name: "Fotos do produto" });
    expect(lista.querySelectorAll("img")).toHaveLength(0); // a principal ainda não chegou
    fireEvent.load(screen.getByRole("img", { name: "Ração Golden" }));
    expect(lista.querySelectorAll("img")).toHaveLength(3);
    const segunda = within(lista).getByRole("button", { name: "Ver foto 2 de 3" });
    await userEvent.setup().click(segunda);
    expect(segunda).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("img", { name: "Ração Golden, foto 2" })).toHaveAttribute("src", extras[0]);
  });

  it("principal que falha não prende as miniaturas (ADR-013)", async () => {
    simularApi({
      [`GET /api/produtos/${ID}`]: () =>
        json(200, { ...DETALHE, fotos_extras: ["https://imagens.exemplo.com/b.webp"] }),
      [`GET /api/produtos/${ID}/relacionados`]: () => json(200, []),
      "GET /api/loja": () => json(200, LOJA),
    });
    abrir();
    const lista = await screen.findByRole("list", { name: "Fotos do produto" });
    fireEvent.error(screen.getByRole("img", { name: "Ração Golden" }));
    expect(lista.querySelectorAll("img")).toHaveLength(2);
  });

  it("mostra até os relacionados recebidos, sem o próprio produto", async () => {
    simularApi({
      [`GET /api/produtos/${ID}`]: () => json(200, DETALHE),
      [`GET /api/produtos/${ID}/relacionados`]: () =>
        json(200, [produto(2), produto(3), produto(4), produto(5)]),
      "GET /api/loja": () => json(200, LOJA),
    });
    abrir();
    const secao = await screen.findByRole("region", { name: "Produtos relacionados" });
    expect(within(secao).getAllByRole("article")).toHaveLength(4);
    expect(within(secao).queryByText("Ração Golden")).not.toBeInTheDocument();
  });

  it("produto inexistente ou Sem estoque mostra só 'Produto não encontrado'", async () => {
    const api = simularApi({
      [`GET /api/produtos/${ID}`]: NAO_ENCONTRADO,
      [`GET /api/produtos/${ID}/relacionados`]: NAO_ENCONTRADO,
      "GET /api/loja": () => json(200, LOJA),
    });
    abrir();
    expect(await screen.findByRole("heading", { level: 1, name: "Produto não encontrado" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver o catálogo" })).toHaveAttribute("href", "/catalogo");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).not.toBeInTheDocument();
    expect(api.contar(`GET /api/produtos/${ID}/relacionados`)).toBe(0);
  });

  it("endereço com id inválido não consulta a API", async () => {
    const api = simularApi({ "GET /api/loja": () => json(200, LOJA) });
    abrir("/produto/abc");
    expect(await screen.findByRole("heading", { name: "Produto não encontrado" })).toBeInTheDocument();
    expect(api.contar("GET /api/produtos")).toBe(0);
  });

  it("falha ao carregar é diferente de 'não encontrado' e permite tentar de novo", async () => {
    simularApi({
      [`GET /api/produtos/${ID}`]: [() => erro(500), () => json(200, DETALHE)],
      [`GET /api/produtos/${ID}/relacionados`]: () => json(200, []),
      "GET /api/loja": () => json(200, LOJA),
    });
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível confirmar a disponibilidade deste produto agora.");
    expect(screen.queryByText("Produto não encontrado")).not.toBeInTheDocument();
    await userEvent.setup().click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Ração Golden" })).toBeInTheDocument();
  });

  it("serviço fora do ar também fala de disponibilidade, com nova tentativa e WhatsApp", async () => {
    simularApi({
      [`GET /api/produtos/${ID}`]: () => erro(503),
      "GET /api/loja": () => json(200, LOJA),
    });
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível confirmar a disponibilidade deste produto agora.");
    expect(alerta).not.toHaveTextContent(/fora do ar/);
    expect(within(alerta).getByRole("button", { name: "Tentar novamente" })).toBeInTheDocument();
    expect(await within(alerta).findByRole("link", { name: /WhatsApp/ })).toBeInTheDocument();
  });

  it("falha só nos relacionados não esconde o produto nem mostra aviso enganoso", async () => {
    simularApi({
      [`GET /api/produtos/${ID}`]: () => json(200, DETALHE),
      [`GET /api/produtos/${ID}/relacionados`]: () => erro(500),
      "GET /api/loja": () => json(200, LOJA),
    });
    abrir();
    expect(await screen.findByRole("heading", { level: 1, name: "Ração Golden" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Produtos relacionados" })).not.toBeInTheDocument();
  });
});
