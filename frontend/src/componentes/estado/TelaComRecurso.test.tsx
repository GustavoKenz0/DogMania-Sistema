import { render, screen } from "@testing-library/react";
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
});
