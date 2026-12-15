import type { ReactNode } from "react";
import type { EstadoRecurso } from "../../hooks/useRecurso";
import { Carregando, Falha, Indisponivel, Vazio } from "./EstadosDaTela";

interface Props<T> {
  estado: EstadoRecurso<T>;
  recarregar: () => void;
  rotuloCarregando?: string;
  tituloVazio: string;
  descricaoVazio?: string;
  children: (dados: T) => ReactNode;
}

/** Escolhe o componente certo para cada estado; as telas só desenham o sucesso. */
export function TelaComRecurso<T>({
  estado,
  recarregar,
  rotuloCarregando,
  tituloVazio,
  descricaoVazio,
  children,
}: Props<T>) {
  switch (estado.tipo) {
    case "carregando":
      return <Carregando rotulo={rotuloCarregando} />;
    case "vazio":
      return <Vazio titulo={tituloVazio} descricao={descricaoVazio} />;
    case "falha":
      return <Falha mensagem={estado.mensagem} onTentarNovamente={recarregar} />;
    case "indisponivel":
      return <Indisponivel onTentarNovamente={recarregar} />;
    case "sucesso":
      return <>{children(estado.dados)}</>;
  }
}
