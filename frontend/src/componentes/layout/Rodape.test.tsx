import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { erro, json, simularApi } from "../../testes/apiPublicaSimulada";
import { Rodape } from "./Rodape";
import { ProvedorLoja } from "./ProvedorLoja";

const LOJA_OFICIAL = {
  nome: "Dogmania Pet Shop",
  endereco: "Av. Humaitá, 299 — Maringá/PR",
  cidade: "Maringá",
  uf: "PR",
  cep: "87014-200",
  telefones: ["(44) 3225-0871", "(44) 3031-7871"],
  whatsapp: "554499865542",
  link_whatsapp: "https://wa.me/554499865542",
  instagram: "dogmaniamaringa",
  link_instagram: "https://www.instagram.com/dogmaniamaringa/",
  horarios: [
    { dia: "Segunda a sexta", abre: "08:30", fecha: "19:00" },
    { dia: "Sábado", abre: "08:30", fecha: "13:00" },
  ],
  observacao_horarios: "Domingo: fechado.",
};

function abrir() {
  return render(
    <MemoryRouter>
      <footer>
        <Rodape />
      </footer>
    </MemoryRouter>,
    { wrapper: ProvedorLoja },
  );
}

describe("rodapé com os dados oficiais (F06, RN-35)", () => {
  it("mostra endereço, CEP, horários, telefones, WhatsApp e Instagram vindos da API", async () => {
    simularApi({ "GET /api/loja": () => json(200, LOJA_OFICIAL) });
    abrir();
    const mapa = await screen.findByRole("link", { name: /Av\. Humaitá, 299/ });
    expect(mapa.getAttribute("href")).toMatch(/^https:\/\/www\.google\.com\/maps\/search\//);
    expect(screen.getByText(/87014-200/)).toBeInTheDocument();
    // Horários em lista de definição (dia | abertura–fechamento), como no rodapé do site anterior.
    expect(screen.getByText("Segunda a sexta").nextElementSibling).toHaveTextContent("08:30–19:00");
    expect(screen.getByText("Sábado").nextElementSibling).toHaveTextContent("08:30–13:00");
    expect(screen.getByText("Domingo: fechado.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "(44) 3225-0871" })).toHaveAttribute("href", "tel:+554432250871");
    expect(screen.getByRole("link", { name: "(44) 3031-7871" })).toHaveAttribute("href", "tel:+554430317871");
    const whatsapp = screen.getByRole("link", { name: /\+55 44 9986-5542/ });
    expect(whatsapp).toHaveAttribute("href", "https://wa.me/554499865542");
    const instagram = screen.getByRole("link", { name: /@dogmaniamaringa/ });
    expect(instagram).toHaveAttribute("href", "https://www.instagram.com/dogmaniamaringa/");
    for (const externo of [mapa, whatsapp, instagram]) {
      expect(externo).toHaveAttribute("target", "_blank");
      expect(externo).toHaveAttribute("rel", "noopener noreferrer");
    }
    expect(screen.getByText(/© \d{4} Dogmania Pet Shop/)).toBeInTheDocument();
  });

  it("Instagram com link de outro domínio não vira link", async () => {
    simularApi({
      "GET /api/loja": () => json(200, { ...LOJA_OFICIAL, link_instagram: "javascript:alert(1)" }),
    });
    abrir();
    expect(await screen.findByText("@dogmaniamaringa")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /@dogmaniamaringa/ })).not.toBeInTheDocument();
  });

  it("falha ao carregar não inventa dados e permite tentar de novo", async () => {
    simularApi({ "GET /api/loja": [() => erro(503), () => json(200, LOJA_OFICIAL)] });
    abrir();
    const aviso = await screen.findByText(/Não foi possível carregar os contatos da loja/);
    expect(within(screen.getByRole("contentinfo")).queryByText(/Humaitá|87014|3225/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Tentar novamente carregar os contatos" }));
    expect(await screen.findByText(/87014-200/)).toBeInTheDocument();
    expect(aviso).not.toBeInTheDocument();
  });
});

describe("link da política de privacidade no rodapé (RNF-18)", () => {
  const linkPolitica = () => screen.getByRole("link", { name: "Política de privacidade" });

  it("aparece enquanto os dados carregam e é o mesmo link depois que chegam", async () => {
    let responder: (resposta: Response) => void = () => undefined;
    simularApi({ "GET /api/loja": () => new Promise<Response>((resolver) => (responder = resolver)) });
    abrir();
    expect(screen.getByText(/Carregando os contatos da loja/)).toBeInTheDocument();
    const link = linkPolitica();
    expect(link).toHaveAttribute("href", "/politica-de-privacidade");
    link.focus();

    responder(json(200, LOJA_OFICIAL));
    expect(await screen.findByText(/87014-200/)).toBeInTheDocument();
    // O elemento não é recriado: quem está com o foco nele não o perde quando os dados chegam.
    expect(linkPolitica()).toBe(link);
    expect(link).toHaveFocus();
  });

  it("continua visível quando os dados da loja falham", async () => {
    simularApi({ "GET /api/loja": () => erro(503) });
    abrir();
    expect(await screen.findByText(/Não foi possível carregar os contatos da loja/)).toBeInTheDocument();
    expect(linkPolitica()).toHaveAttribute("href", "/politica-de-privacidade");
  });
});
