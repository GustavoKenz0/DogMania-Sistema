import { describe, expect, it } from "vitest";
import { ErroApi } from "../../../api/cliente";
import { desfechoDoEnvio } from "./desfecho";

describe("envio de imagem recusado pelo limite (RNF-14, ADR-008)", () => {
  it("mostra a mensagem do servidor, que pede para aguardar", () => {
    const erro = new ErroApi("muitas_tentativas", "Muitas tentativas. Aguarde alguns minutos.", 429);
    expect(desfechoDoEnvio(erro)).toEqual({
      tipo: "erro",
      mensagem: "Muitas tentativas. Aguarde alguns minutos.",
    });
  });
});
