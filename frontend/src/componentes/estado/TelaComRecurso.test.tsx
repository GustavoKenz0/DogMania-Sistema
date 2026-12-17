import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { EstadoRecurso } from "../../hooks/useRecurso";
import { TelaComRecurso } from "./TelaComRecurso";

function tela(estado: EstadoRecurso<string[]>) {
  return render(
    <TelaComRecurso
      estado={estado}
      recarregar={vi.fn()}
      rotuloCarregando="Carregando lista"
      tituloVazio="Lista vazia"
    >
      {(itens) => <ul>{itens.map((i) => <li key={i}>{i}</li>)}</ul>}
    </TelaComRecurso>,
  );
}

describe("TelaComRecurso", () => {
  it("mostra cada estado sem confundir erro com vazio", () => {
    tela({ tipo: "carregando" });
    expect(screen.getByRole("status")).toHaveTextContent("Carregando lista");
  });

  it("vazio", () => {
    tela({ tipo: "vazio" });
    expect(screen.getByRole("status")).toHaveTextContent("Lista vazia");
  });

  it("sucesso", () => {
    tela({ tipo: "sucesso", dados: ["Ração", "Coleira"] });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("falha", () => {
    tela({ tipo: "falha", mensagem: "Algo deu errado." });
    expect(screen.getByRole("alert")).toHaveTextContent("Algo deu errado.");
  });

  it("indisponível", () => {
    tela({ tipo: "indisponivel" });
    expect(screen.getByRole("alert")).toHaveTextContent(/fora do ar/i);
  });

  it("ações extras aparecem só na falha e no indisponível, nunca no vazio", () => {
    const acoes = <a href="/catalogo">Ver catálogo</a>;
    const desenhar = (estado: EstadoRecurso<string[]>) =>
      render(
        <TelaComRecurso estado={estado} recarregar={vi.fn()} tituloVazio="Vazio" acoesFalha={acoes}>
          {() => null}
        </TelaComRecurso>,
      );
    const falha = desenhar({ tipo: "falha", mensagem: "x" });
    expect(screen.getByRole("link", { name: "Ver catálogo" })).toBeInTheDocument();
    falha.unmount();
    const fora = desenhar({ tipo: "indisponivel" });
    expect(screen.getByRole("link", { name: "Ver catálogo" })).toBeInTheDocument();
    fora.unmount();
    desenhar({ tipo: "vazio" });
    expect(screen.queryByRole("link", { name: "Ver catálogo" })).not.toBeInTheDocument();
  });
});

describe("TelaComRecurso: dados desatualizados (falha ao atualizar)", () => {
  it("mostra os dados com aviso claro de que podem estar desatualizados", () => {
    tela({ tipo: "sucesso", dados: ["Ração"], desatualizado: "falha" });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível atualizar agora. Os dados abaixo podem estar desatualizados.",
    );
  });

  it("serviço fora do ar também avisa", () => {
    tela({ tipo: "sucesso", dados: ["Ração"], desatualizado: "indisponivel" });
    expect(screen.getByRole("alert")).toHaveTextContent(/podem estar desatualizados/);
  });

  it("Tentar novamente usa atualizar (mantém os dados) quando informado", async () => {
    const recarregar = vi.fn();
    const atualizar = vi.fn();
    render(
      <TelaComRecurso
        estado={{ tipo: "sucesso", dados: ["Ração"], desatualizado: "falha" }}
        recarregar={recarregar}
        atualizar={atualizar}
        tituloVazio="Vazio"
        mensagemDesatualizado="Lista talvez velha."
        acoesFalha={<a href="/x">Falar com a loja</a>}
      >
        {(itens) => <p>{itens.join(",")}</p>}
      </TelaComRecurso>,
    );
    const alerta = screen.getByRole("alert");
    expect(alerta).toHaveTextContent("Lista talvez velha.");
    expect(within(alerta).getByRole("link", { name: "Falar com a loja" })).toBeInTheDocument();
    await userEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    expect(atualizar).toHaveBeenCalledTimes(1);
    expect(recarregar).not.toHaveBeenCalled();
  });

  it("sem atualizar, a nova tentativa usa recarregar", async () => {
    const recarregar = vi.fn();
    render(
      <TelaComRecurso
        estado={{ tipo: "sucesso", dados: ["Ração"], desatualizado: "falha" }}
        recarregar={recarregar}
        tituloVazio="Vazio"
      >
        {(itens) => <p>{itens.join(",")}</p>}
      </TelaComRecurso>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });

  it("dados confirmados não mostram aviso", () => {
    tela({ tipo: "sucesso", dados: ["Ração"] });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
