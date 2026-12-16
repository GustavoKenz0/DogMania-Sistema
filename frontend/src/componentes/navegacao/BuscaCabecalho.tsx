import { useId, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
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
      <button type="submit" className="busca__botao">
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20">
          <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <path d="M15.5 15.5 21 21" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <span className="visualmente-oculto">Buscar</span>
      </button>
    </form>
  );
}
