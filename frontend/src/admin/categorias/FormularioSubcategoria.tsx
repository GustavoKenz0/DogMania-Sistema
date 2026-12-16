import { useId, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Campo } from "../Campo";
import { LIGACOES_MAX, NOME_MAX, validarNome } from "./categoriasApi";
import type { CategoriaAdmin, SubcategoriaAdmin } from "./categoriasApi";
import type { FalhaAcao } from "./acoes";

interface Props {
  categorias: CategoriaAdmin[];
  /** Ausente: nova subcategoria. */
  subcategoria?: SubcategoriaAdmin;
  aoSalvar: (nome: string, ligadasIds: string[]) => Promise<FalhaAcao | null>;
  aoCancelar: () => void;
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
}

/**
 * Criar ou editar subcategoria com as ligações da RN-12 (ADR-005): o administrador marca em
 * quais outras subcategorias ela também aparece; o conjunto enviado substitui o anterior.
 */
export function FormularioSubcategoria({ categorias, subcategoria, aoSalvar, aoCancelar }: Props) {
  const idAjuda = useId();
  const idErroLigacoes = useId();
  const [nome, setNome] = useState(subcategoria?.nome ?? "");
  const [marcadas, setMarcadas] = useState<Set<string>>(
    () => new Set(subcategoria?.ligadas_ids ?? []),
  );
  const [filtro, setFiltro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<FalhaAcao | null>(null);

  const opcoes = useMemo(
    () =>
      categorias.flatMap((c) =>
        c.subcategorias
          .filter((s) => s.id !== subcategoria?.id)
          .map((s) => ({ id: s.id, rotulo: `${c.nome} › ${s.nome}` })),
      ),
    [categorias, subcategoria?.id],
  );
  const visiveis = opcoes.filter((o) => normalizar(o.rotulo).includes(normalizar(filtro.trim())));
  const noLimite = marcadas.size >= LIGACOES_MAX;

  function alternar(id: string) {
    setMarcadas((atual) => {
      const nova = new Set(atual);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    const erroNome = validarNome(nome, false);
    if (erroNome) {
      setFalha({ campos: { nome: erroNome } });
      return;
    }
    setEnviando(true);
    setFalha(null);
    // Ordem do menu, para o pedido ser previsível.
    const ids = opcoes.filter((o) => marcadas.has(o.id)).map((o) => o.id);
    const resultado = await aoSalvar(nome, ids);
    setEnviando(false);
    setFalha(resultado);
  }

  const titulo = subcategoria ? "Editar subcategoria" : "Nova subcategoria";
  return (
    <form className="categorias__formulario" aria-label={titulo} onSubmit={enviar} noValidate>
      <h3>{titulo}</h3>
      <Campo
        rotulo="Nome da subcategoria"
        value={nome}
        maxLength={NOME_MAX}
        onChange={(e) => setNome(e.target.value)}
        erro={falha?.campos.nome}
        autoFocus
      />
      <fieldset
        className="categorias__ligacoes"
        aria-describedby={falha?.campos.ligadas_ids ? `${idAjuda} ${idErroLigacoes}` : idAjuda}
      >
        <legend>Também aparece em</legend>
        <p id={idAjuda} className="campo__ajuda">
          O produto cadastrado nesta subcategoria aparece também nas marcadas, e o das marcadas
          aparece nesta. Desmarcar desfaz a ligação sem mudar os produtos.
        </p>
        <p className="categorias__contador" aria-live="polite">
          {marcadas.size} de {LIGACOES_MAX} marcadas
        </p>
        <Campo
          rotulo="Filtrar subcategorias"
          type="search"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          onKeyDown={(e) => {
            // Enter no filtro só filtra: não envia o formulário.
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <ul className="categorias__opcoes">
          {visiveis.map((o) => (
            <li key={o.id}>
              <label className="categorias__opcao">
                <input
                  type="checkbox"
                  checked={marcadas.has(o.id)}
                  disabled={noLimite && !marcadas.has(o.id)}
                  onChange={() => alternar(o.id)}
                />
                {o.rotulo}
              </label>
            </li>
          ))}
        </ul>
        {visiveis.length === 0 ? (
          <p className="campo__ajuda">Nenhuma subcategoria encontrada.</p>
        ) : null}
        {falha?.campos.ligadas_ids ? (
          <p id={idErroLigacoes} className="campo__erro" role="alert">
            {falha.campos.ligadas_ids}
          </p>
        ) : null}
      </fieldset>
      {falha?.mensagem ? (
        <p className="mensagem-erro" role="alert">
          {falha.mensagem}
        </p>
      ) : null}
      <div className="categorias__botoes">
        <button type="submit" className="botao" disabled={enviando}>
          {enviando ? "Salvando…" : "Salvar subcategoria"}
        </button>
        <button
          type="button"
          className="botao botao--secundario"
          onClick={aoCancelar}
          disabled={enviando}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
