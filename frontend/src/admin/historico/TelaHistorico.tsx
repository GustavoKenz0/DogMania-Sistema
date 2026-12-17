import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ErroApi } from "../../api/cliente";
import { TelaComRecurso } from "../../componentes/estado/TelaComRecurso";
import { useRecurso } from "../../hooks/useRecurso";
import { Campo } from "../Campo";
import { useSessaoAdmin } from "../ContextoSessao";
import {
  DIAS_RETENCAO,
  PAINEL_INDISPONIVEL,
  ROTULO_ACAO,
  ROTULO_PAPEL,
  ROTULO_TIPO,
  consultarAuditoria,
  diferencas,
  escreverFiltros,
  formatarDataHora,
  lerFiltros,
  limitesPeriodo,
  periodoIgnorado,
  rotuloDe,
  temFiltro,
  validarPeriodo,
} from "./historicoApi";
import type {
  AcaoAuditoria,
  ErrosPeriodo,
  FiltrosHistorico,
  PaginaAuditoria,
  RegistroAuditoria,
  TipoItemAuditoria,
} from "./historicoApi";
import "./historico.css";

/**
 * Histórico de alterações (F14 · RN-38): consulta dos últimos 14 dias, só leitura. Os filtros
 * ficam no endereço (F17), então recarregar ou compartilhar o link mantém o resultado.
 */
export function TelaHistorico() {
  const { perdeuAcesso } = useSessaoAdmin();
  const [params, setParams] = useSearchParams();
  // Um "agora" por leitura do endereço (não por visita): a janela de 14 dias acompanha a virada
  // do dia, e o mesmo instante serve para ler os filtros e para os limites do formulário.
  const { filtros, agora } = useMemo(() => {
    const instante = new Date();
    return { filtros: lerFiltros(params, instante), agora: instante };
  }, [params]);
  const ignorouPeriodo = periodoIgnorado(params, filtros);
  const chave = escreverFiltros(filtros).toString();
  const chaveSemPagina = escreverFiltros({ ...filtros, pagina: 1 }).toString();
  const [itemEscolhido, setItemEscolhido] = useState<{ id: string; nome: string } | null>(null);
  const refResultado = useRef<HTMLHeadingElement>(null);
  const refTitulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = "Histórico — Painel Dogmania";
  }, []);

  const carregar = useCallback(
    async (sinal: AbortSignal) => {
      try {
        return await consultarAuditoria(filtros, sinal);
      } catch (erro) {
        if (erro instanceof ErroApi && erro.tipo === "nao_autenticado") perdeuAcesso();
        throw erro;
      }
    },
    [filtros, perdeuAcesso],
  );
  const { estado, recarregar: reconsultar } = useRecurso(
    carregar,
    { vazio: (pagina: PaginaAuditoria) => pagina.itens.length === 0 },
    [chave],
  );

  /** "Tentar novamente" some com a falha: o foco vai para o título da página. */
  const recarregar = useCallback(() => {
    reconsultar();
    refTitulo.current?.focus();
  }, [reconsultar]);

  /**
   * Troca os filtros no endereço. O botão usado pode sumir (lista e formulário são refeitos):
   * o foco vai para o título do resultado, para o teclado e o leitor de tela não se perderem.
   */
  const aplicar = useCallback(
    (novos: FiltrosHistorico) => {
      setParams(escreverFiltros(novos));
      refResultado.current?.focus();
    },
    [setParams],
  );

  const irParaPagina = (pagina: number) => aplicar({ ...filtros, pagina });

  const verItem = (registro: RegistroAuditoria) => {
    setItemEscolhido({ id: registro.item_id, nome: registro.item_nome });
    aplicar({ ...filtros, item: registro.item_id, pagina: 1 });
  };

  // Página além do total também é "com filtros": não dá para afirmar que não houve alterações.
  const filtrado = temFiltro(filtros) || filtros.pagina > 1;

  const nomeDoItem = (): string => {
    if (itemEscolhido && itemEscolhido.id === filtros.item) return itemEscolhido.nome;
    if (estado.tipo === "sucesso") {
      const doItem = estado.dados.itens.find((r) => r.item_id === filtros.item);
      if (doItem) return doItem.item_nome;
    }
    return "o item escolhido";
  };

  return (
    <section className="historico" aria-labelledby="titulo-historico">
      <div className="painel__topo">
        <h1 id="titulo-historico" ref={refTitulo} tabIndex={-1}>
          Histórico de alterações
        </h1>
        <Link to="/dogmania-painel" className="botao botao--secundario">
          Voltar ao painel
        </Link>
      </div>
      <p className="historico__explicacao">
        Cadastros, edições, mudanças de disponibilidade e exclusões de produtos e categorias dos
        últimos {DIAS_RETENCAO} dias. Os registros não podem ser editados nem apagados.
      </p>

      <FormularioFiltros
        key={chaveSemPagina}
        filtros={filtros}
        agora={agora}
        aoFiltrar={(novos) => aplicar({ ...novos, item: filtros.item, pagina: 1 })}
        aoLimpar={() => aplicar({ pagina: 1 })}
      />

      {ignorouPeriodo ? (
        <p className="aviso historico__aviso-periodo" role="status">
          O período do endereço foi ignorado: o histórico guarda só os últimos {DIAS_RETENCAO} dias
          e as datas precisam existir.
        </p>
      ) : null}

      {filtros.item ? (
        <div className="historico__item-filtrado">
          <p>Mostrando só o histórico de: {nomeDoItem()}</p>
          <button
            type="button"
            className="botao botao--secundario"
            onClick={() => aplicar({ ...filtros, item: undefined, pagina: 1 })}
          >
            Ver todos os itens
          </button>
        </div>
      ) : null}

      <h2 className="historico__resultado-titulo" ref={refResultado} tabIndex={-1}>
        Resultado
      </h2>
      <TelaComRecurso
        estado={estado}
        recarregar={recarregar}
        rotuloCarregando="Carregando o histórico…"
        mensagemIndisponivel={PAINEL_INDISPONIVEL.mensagem}
        descricaoIndisponivel={PAINEL_INDISPONIVEL.descricao}
        tituloVazio={
          filtrado
            ? "Nenhuma alteração encontrada com esses filtros."
            : `Nenhuma alteração nos últimos ${DIAS_RETENCAO} dias.`
        }
        descricaoVazio={
          filtrado ? "Mude ou limpe os filtros para ver mais registros." : undefined
        }
      >
        {(pagina) => (
          <>
            <p className="historico__total">
              {pagina.total === 1
                ? "1 alteração encontrada"
                : `${pagina.total} alterações encontradas`}
            </p>
            <ol className="historico__lista">
              {pagina.itens.map((registro) => (
                <li key={registro.id}>
                  <CartaoRegistro
                    registro={registro}
                    aoVerItem={filtros.item === registro.item_id ? undefined : verItem}
                  />
                </li>
              ))}
            </ol>
            <Paginacao
              pagina={pagina.pagina}
              totalPaginas={pagina.total_paginas}
              aoIr={irParaPagina}
            />
          </>
        )}
      </TelaComRecurso>
      {estado.tipo === "vazio" && filtros.pagina > 1 ? (
        <button
          type="button"
          className="botao botao--secundario"
          onClick={() => aplicar({ ...filtros, pagina: 1 })}
        >
          Ir para a página 1
        </button>
      ) : null}
    </section>
  );
}

interface PropsFormulario {
  filtros: FiltrosHistorico;
  agora: Date;
  aoFiltrar: (filtros: FiltrosHistorico) => void;
  aoLimpar: () => void;
}

function FormularioFiltros({ filtros, agora, aoFiltrar, aoLimpar }: PropsFormulario) {
  const [de, setDe] = useState(filtros.de ?? "");
  const [ate, setAte] = useState(filtros.ate ?? "");
  const [acao, setAcao] = useState<string>(filtros.acao ?? "");
  const [tipo, setTipo] = useState<string>(filtros.tipo ?? "");
  const [erros, setErros] = useState<ErrosPeriodo>({});
  const refForm = useRef<HTMLFormElement>(null);
  const idAcao = useId();
  const idTipo = useId();
  const { min, max } = limitesPeriodo(agora);

  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    const novos = validarPeriodo(de, ate, new Date());
    setErros(novos);
    if (novos.de || novos.ate) {
      // Leva o teclado ao primeiro campo com problema (o erro já está ligado a ele).
      const campos = refForm.current?.querySelectorAll<HTMLInputElement>("input[type='date']");
      campos?.[novos.de ? 0 : 1]?.focus();
      return;
    }
    aoFiltrar({
      de: de || undefined,
      ate: ate || undefined,
      acao: (acao || undefined) as AcaoAuditoria | undefined,
      tipo: (tipo || undefined) as TipoItemAuditoria | undefined,
      pagina: 1,
    });
  };

  return (
    <form
      ref={refForm}
      className="historico__filtros"
      aria-label="Filtrar o histórico"
      onSubmit={enviar}
      noValidate
    >
      <fieldset className="historico__periodo">
        <legend>Período</legend>
        <Campo
          rotulo="De"
          type="date"
          min={min}
          max={max}
          value={de}
          erro={erros.de}
          onChange={(e) => setDe(e.target.value)}
        />
        <Campo
          rotulo="Até"
          type="date"
          min={min}
          max={max}
          value={ate}
          erro={erros.ate}
          onChange={(e) => setAte(e.target.value)}
        />
      </fieldset>
      <div className="campo">
        <label className="campo__rotulo" htmlFor={idAcao}>
          Ação
        </label>
        <select
          id={idAcao}
          className="campo__entrada"
          value={acao}
          onChange={(e) => setAcao(e.target.value)}
        >
          <option value="">Todas as ações</option>
          {Object.entries(ROTULO_ACAO).map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>
      </div>
      <div className="campo">
        <label className="campo__rotulo" htmlFor={idTipo}>
          Tipo de item
        </label>
        <select
          id={idTipo}
          className="campo__entrada"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
        >
          <option value="">Todos os itens</option>
          {Object.entries(ROTULO_TIPO).map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>
      </div>
      <div className="historico__botoes">
        <button type="submit" className="botao">
          Filtrar
        </button>
        <button type="button" className="botao botao--secundario" onClick={aoLimpar}>
          Limpar filtros
        </button>
      </div>
    </form>
  );
}

interface PropsCartao {
  registro: RegistroAuditoria;
  aoVerItem?: (registro: RegistroAuditoria) => void;
}

/** Um registro, só leitura. Tudo o que vem do servidor é texto (o React escapa). */
function CartaoRegistro({ registro, aoVerItem }: PropsCartao) {
  const idTitulo = useId();
  const mudancas = diferencas(registro.antes, registro.depois);
  const acao = rotuloDe(ROTULO_ACAO, registro.acao) ?? registro.acao;
  const tipo = rotuloDe(ROTULO_TIPO, registro.tipo_item) ?? registro.tipo_item;
  const papel = rotuloDe(ROTULO_PAPEL, registro.conta_papel) ?? registro.conta_papel;
  return (
    <article className="historico__registro" aria-labelledby={idTitulo}>
      <h3 id={idTitulo} className="historico__registro-titulo">
        {acao} · {tipo}: {registro.item_nome}
      </h3>
      <dl className="historico__meta">
        <div>
          <dt>Quando</dt>
          <dd>
            <time dateTime={registro.ocorrido_em}>{formatarDataHora(registro.ocorrido_em)}</time>
          </dd>
        </div>
        <div>
          <dt>Quem</dt>
          <dd>{papel}</dd>
        </div>
      </dl>
      {mudancas.length ? (
        // Pode rolar na horizontal em telas estreitas: precisa de foco e nome (WCAG 2.1.1).
        <div
          className="historico__tabela-rolagem"
          role="region"
          aria-label={`Valores antes e depois: ${registro.item_nome}`}
          tabIndex={0}
        >
          <table className="historico__tabela">
            <caption className="historico__oculto">Valores antes e depois</caption>
            <thead>
              <tr>
                <th scope="col">Campo</th>
                <th scope="col">Antes</th>
                <th scope="col">Depois</th>
              </tr>
            </thead>
            <tbody>
              {mudancas.map((m) => (
                <tr key={m.campo}>
                  <th scope="row">{m.rotulo}</th>
                  <td>{m.antes ?? <SemValor />}</td>
                  <td>{m.depois ?? <SemValor />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="historico__sem-detalhes">Sem detalhes de valores neste registro.</p>
      )}
      {aoVerItem ? (
        <button
          type="button"
          className="botao botao--secundario historico__ver-item"
          onClick={() => aoVerItem(registro)}
        >
          Ver histórico deste item<span className="historico__oculto">: {registro.item_nome}</span>
        </button>
      ) : null}
    </article>
  );
}

function SemValor() {
  return <span className="historico__sem-valor">(sem valor)</span>;
}

interface PropsPaginacao {
  pagina: number;
  totalPaginas: number;
  aoIr: (pagina: number) => void;
}

function Paginacao({ pagina, totalPaginas, aoIr }: PropsPaginacao) {
  if (totalPaginas <= 1) return null;
  return (
    <nav className="historico__paginacao" aria-label="Páginas do histórico">
      <button
        type="button"
        className="botao botao--secundario"
        disabled={pagina <= 1}
        onClick={() => aoIr(pagina - 1)}
      >
        Anterior
      </button>
      <span>{`Página ${pagina} de ${totalPaginas}`}</span>
      <button
        type="button"
        className="botao botao--secundario"
        disabled={pagina >= totalPaginas}
        onClick={() => aoIr(pagina + 1)}
      >
        Próxima
      </button>
    </nav>
  );
}
