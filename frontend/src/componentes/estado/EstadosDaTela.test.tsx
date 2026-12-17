import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Carregando, Falha, Indisponivel, Vazio } from "./EstadosDaTela";

describe("estados de tela (F17)", () => {
  it("carregando é anunciado ao leitor de tela", () => {
    render(<Carregando rotulo="Carregando produtos" />);
    expect(screen.getByRole("status")).toHaveTextContent("Carregando produtos");
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
  });

  it("vazio não é erro", () => {
    render(<Vazio titulo="Nenhum produto encontrado" />);
    expect(screen.getByRole("status")).toHaveTextContent("Nenhum produto encontrado");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falha oferece nova tentativa", async () => {
    const tentarNovamente = vi.fn();
    render(<Falha onTentarNovamente={tentarNovamente} />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(tentarNovamente).toHaveBeenCalledOnce();
  });

  it("indisponível é diferente de falha comum e também permite tentar de novo", async () => {
    const tentarNovamente = vi.fn();
    render(<Indisponivel onTentarNovamente={tentarNovamente} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/fora do ar/i);
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(tentarNovamente).toHaveBeenCalledOnce();
  });

  it("falha e indisponível aceitam ação extra, como contato com a loja (RF-CLI-01)", () => {
    const contato = <a href="https://wa.me/5544">Falar com a loja</a>;
    const { unmount } = render(<Falha onTentarNovamente={vi.fn()} acoes={contato} />);
    expect(screen.getByRole("link", { name: "Falar com a loja" })).toBeInTheDocument();
    unmount();
    render(<Indisponivel onTentarNovamente={vi.fn()} acoes={contato} />);
    expect(screen.getByRole("link", { name: "Falar com a loja" })).toBeInTheDocument();
  });

  it("indisponível aceita mensagem própria (painel), sem o texto do site público", () => {
    render(
      <Indisponivel
        onTentarNovamente={vi.fn()}
        mensagem="O servidor do painel não respondeu agora."
        descricao="Tente de novo em instantes."
      />,
    );
    const alerta = screen.getByRole("alert");
    expect(alerta).toHaveTextContent("O servidor do painel não respondeu agora.");
    expect(alerta).toHaveTextContent("Tente de novo em instantes.");
    expect(alerta).not.toHaveTextContent(/WhatsApp|fora do ar/);
  });
});
