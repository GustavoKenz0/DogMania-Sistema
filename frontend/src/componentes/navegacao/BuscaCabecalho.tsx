import { useId, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Icone } from "../icones/Icone";
import { LIMITE_BUSCA, urlCatalogo } from "./filtrosCatalogo";
import type { FiltrosCatalogo } from "./filtrosCatalogo";

interface Props {
  /** Filtros atuais do catálogo; a busca os mantém (RN-26). Fora do catálogo, vazio. */
  filtros: FiltrosCatalogo;
}

/** Busca do cabeçalho (F02): leva a /catalogo?busca=..., combinada com a categoria atual. */
export function BuscaCabecalho({ filtros }: Props) {
  const navegar = useNavigate();
  const idCampo = useId();
  const [termo, setTermo] = useState(filtros.busca ?? "");

  function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    navegar(urlCatalogo({ categoria: filtros.categoria, subcategoria: filtros.subcategoria, busca: termo }));
  }

  return (
    <form role="search" className="busca" onSubmit={buscar}>
      <Icone nome="busca" tamanho={22} className="busca__lupa" />
      <label htmlFor={idCampo} className="visualmente-oculto">
        Buscar produtos
      </label>
      <input
        id={idCampo}
        className="busca__campo"
        type="search"
        name="busca"
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        maxLength={LIMITE_BUSCA}
        placeholder="O que seu pet precisa?"
        autoComplete="off"
        enterKeyHint="search"
      />
      {termo ? (
        <button type="button" className="busca__limpar" onClick={() => setTermo("")}>
          <Icone nome="fechar" tamanho={18} />
          <span className="visualmente-oculto">Limpar busca</span>
        </button>
      ) : null}
      <button type="submit" className="busca__botao">
        <Icone nome="busca" tamanho={19} />
        <span className="visualmente-oculto">Buscar</span>
      </button>
    </form>
  );
}
