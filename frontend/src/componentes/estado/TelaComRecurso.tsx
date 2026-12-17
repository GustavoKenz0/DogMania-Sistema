import type { ReactNode } from "react";
import type { EstadoRecurso } from "../../hooks/useRecurso";
import { Carregando, Falha, Indisponivel, Vazio } from "./EstadosDaTela";

interface Props<T> {
  estado: EstadoRecurso<T>;
  recarregar: () => void;
  rotuloCarregando?: string;
  tituloVazio: string;
  descricaoVazio?: string;
  /** Ações extras na falha e no indisponível (ex.: contato com a loja). Nunca no vazio. */
  acoesFalha?: ReactNode;
  /** Texto próprio do "indisponível" (ex.: painel, sem citar o WhatsApp). Padrão: site público. */
  mensagemIndisponivel?: string;
  descricaoIndisponivel?: string;
  children: (dados: T) => ReactNode;
}

/** Escolhe o componente certo para cada estado; as telas só desenham o sucesso. */
export function TelaComRecurso<T>({
  estado,
  recarregar,
  rotuloCarregando,
  tituloVazio,
  descricaoVazio,
  acoesFalha,
  mensagemIndisponivel,
  descricaoIndisponivel,
  children,
}: Props<T>) {
  switch (estado.tipo) {
    case "carregando":
      return <Carregando rotulo={rotuloCarregando} />;
    case "vazio":
      return <Vazio titulo={tituloVazio} descricao={descricaoVazio} />;
    case "falha":
      return <Falha mensagem={estado.mensagem} onTentarNovamente={recarregar} acoes={acoesFalha} />;
    case "indisponivel":
      return (
        <Indisponivel
          onTentarNovamente={recarregar}
          acoes={acoesFalha}
          mensagem={mensagemIndisponivel}
          descricao={descricaoIndisponivel}
        />
      );
    case "sucesso":
      return <>{children(estado.dados)}</>;
  }
}
