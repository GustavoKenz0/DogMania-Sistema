import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Icone } from "../../../componentes/icones/Icone";
import { useSessaoAdmin } from "../../ContextoSessao";
import { desfechoDoEnvio } from "./desfecho";
import { FOTOS_MAX } from "./estadoFormulario";
import type { FotoFormulario, FotosFormulario } from "./estadoFormulario";
import {
  TIPOS_ACEITOS,
  lerComoDataUrl,
  reduzirParaEnvio,
  urlSeguraParaPrevia,
  verificarArquivoImagem,
} from "./imagem";
import { enviarImagem } from "./produtosApi";
import { validarUrlImagem } from "./validacao";

interface Props {
  idArquivo: string;
  idUrl: string;
  valor: FotosFormulario;
  /** Sempre por função: os envios terminam depois e não podem usar um valor antigo. */
  aoMudar: (atualizar: (anterior: FotosFormulario) => FotosFormulario) => void;
  /** Erro da validação do formulário ou do servidor (422) para as fotos. */
  erro?: string;
  desabilitado?: boolean;
}

/** O que o envio precisa e o formulário não: fica fora dos valores comparados e gravados. */
interface EnvioLocal {
  arquivo: File;
  controle: AbortController;
}

const trocarFoto =
  (id: string, mudanca: Partial<FotoFormulario>) =>
  (anterior: FotosFormulario): FotosFormulario => ({
    ...anterior,
    fotos: anterior.fotos.map((f) => (f.id === id ? { ...f, ...mudanca } : f)),
  });

/**
 * Fotos do produto (F13, RN-14, ADR-013): até 6, a primeira é a principal. Escolher já envia, uma
 * por vez. O X e a ordem mudam só o formulário: o produto muda quando o administrador salva.
 */
export function CampoFotos({ idArquivo, idUrl, valor, aoMudar, erro, desabilitado }: Props) {
  const { sessao, perdeuAcesso } = useSessaoAdmin();
  const { fotos } = valor;
  const raiz = useRef<HTMLFieldSetElement>(null);
  const envios = useRef(new Map<string, EnvioLocal>());
  const fila = useRef<Promise<void>>(Promise.resolve());
  const [previas, setPrevias] = useState<Record<string, string>>({});
  const [progresso, setProgresso] = useState<{ id: string; porcentagem: number } | null>(null);
  const [semPrevia, setSemPrevia] = useState<readonly string[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erroUrl, setErroUrl] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  /** Lida depois de conferir os arquivos: duas escolhas seguidas não passam do limite. */
  const vagas = useRef(0);
  useEffect(() => {
    vagas.current = FOTOS_MAX - fotos.length;
  }, [fotos.length]);

  // Sair da tela cancela os envios, inclusive os que esperam na fila.
  const naTela = useRef(true);
  useEffect(() => {
    naTela.current = true;
    const emCurso = envios.current;
    return () => {
      naTela.current = false;
      emCurso.forEach((envio) => envio.controle.abort());
    };
  }, []);

  /** Foca a foto, não o X: um Enter repetido não pode excluir sem querer. */
  function focarFoto(id: string) {
    raiz.current?.querySelector<HTMLElement>(`[data-foto="${id}"]`)?.focus();
  }

  async function enviarUma(id: string, { arquivo, controle }: EnvioLocal) {
    const { signal: sinal } = controle;
    if (sinal.aborted) return;
    try {
      const pronto = await reduzirParaEnvio(arquivo);
      if (sinal.aborted) return;
      const previa = await lerComoDataUrl(pronto).catch(() => null);
      if (sinal.aborted) return;
      if (previa) setPrevias((p) => ({ ...p, [id]: previa }));
      setProgresso({ id, porcentagem: 0 });
      const enviada = await enviarImagem(sessao.csrf_token, pronto, {
        aoProgresso: (porcentagem) => setProgresso({ id, porcentagem }),
        sinal,
      });
      envios.current.delete(id);
      aoMudar(
        trocarFoto(id, {
          situacao: "pronta",
          imagem: { tipo: "arquivo", chave: enviada.chave },
          url: enviada.url,
        }),
      );
      setAnuncio(`${arquivo.name}: foto enviada.`);
    } catch (falha) {
      if (sinal.aborted) return;
      const desfecho = desfechoDoEnvio(falha);
      if (desfecho.tipo === "sem_acesso") {
        perdeuAcesso();
        return;
      }
      aoMudar(trocarFoto(id, { situacao: "falhou", erro: desfecho.mensagem }));
    } finally {
      setProgresso((p) => (p?.id === id ? null : p));
    }
  }

  /** Uma por vez: poupa a memória do celular e a fila do servidor (ADR-013). */
  function enfileirar(id: string, arquivo: File) {
    const envio = { arquivo, controle: new AbortController() };
    envios.current.set(id, envio);
    fila.current = fila.current.then(() => enviarUma(id, envio));
  }

  async function escolher(evento: ChangeEvent<HTMLInputElement>) {
    const entrada = evento.target;
    const arquivos = [...(entrada.files ?? [])];
    entrada.value = ""; // permite escolher o mesmo arquivo de novo depois de excluir
    if (arquivos.length === 0) return;
    aoMudar((anterior) => ({ ...anterior, conferindo: true }));
    const problemas = await Promise.all(arquivos.map(verificarArquivoImagem));
    if (!naTela.current) return;
    const novosAvisos = arquivos.flatMap((a, i) => (problemas[i] ? [`${a.name}: ${problemas[i]}`] : []));
    const aceitos = arquivos.filter((_, i) => !problemas[i]);
    const cabem = aceitos.slice(0, Math.max(0, vagas.current));
    const sobra = aceitos.length - cabem.length;
    if (sobra > 0) {
      novosAvisos.push(
        `O produto aceita até ${FOTOS_MAX} fotos: ${sobra === 1 ? "1 ficou" : `${sobra} ficaram`} de fora.`,
      );
    }
    setAvisos(novosAvisos);
    vagas.current -= cabem.length;
    const novas = cabem.map((arquivo) => ({ arquivo, id: crypto.randomUUID() }));
    aoMudar((anterior) => ({
      ...anterior,
      conferindo: undefined,
      fotos: [
        ...anterior.fotos,
        ...novas.map(({ id, arquivo }): FotoFormulario => ({
          id,
          nome: arquivo.name,
          situacao: "enviando",
          imagem: null,
          url: "",
        })),
      ],
    }));
    novas.forEach(({ id, arquivo }) => enfileirar(id, arquivo));
  }

  function tentarDeNovo(foto: FotoFormulario) {
    const envio = envios.current.get(foto.id);
    if (!envio) return;
    aoMudar(trocarFoto(foto.id, { situacao: "enviando", erro: undefined }));
    enfileirar(foto.id, envio.arquivo);
    focarFoto(foto.id);
  }

  function excluir(foto: FotoFormulario, posicao: number) {
    envios.current.get(foto.id)?.controle.abort();
    envios.current.delete(foto.id);
    setPrevias((p) => Object.fromEntries(Object.entries(p).filter(([id]) => id !== foto.id)));
    aoMudar((anterior) => ({ ...anterior, fotos: anterior.fotos.filter((f) => f.id !== foto.id) }));
    setAvisos([]);
    setAnuncio(`Foto ${posicao} excluída.`);
    // O botão some junto com a foto: o foco vai para a vizinha ou para a escolha (WCAG 2.4.3).
    const vizinha = fotos[posicao] ?? fotos[posicao - 2];
    if (vizinha) focarFoto(vizinha.id);
    else document.getElementById(idArquivo)?.focus();
  }

  function tornarPrincipal(foto: FotoFormulario) {
    aoMudar((anterior) => ({
      ...anterior,
      fotos: [
        ...anterior.fotos.filter((f) => f.id === foto.id),
        ...anterior.fotos.filter((f) => f.id !== foto.id),
      ],
    }));
    setAnuncio("Foto principal trocada.");
    focarFoto(foto.id);
  }

  function adicionarEndereco() {
    const url = valor.urlDigitada.trim();
    const problema =
      validarUrlImagem(url) ??
      (fotos.some((f) => f.imagem?.tipo === "url" && f.imagem.url === url)
        ? "Este endereço já está nas fotos."
        : fotos.length >= FOTOS_MAX
          ? `O produto aceita até ${FOTOS_MAX} fotos. Exclua uma para adicionar outra.`
          : undefined);
    if (problema) {
      setErroUrl(problema);
      document.getElementById(idUrl)?.focus();
      return;
    }
    setErroUrl(null);
    const id = crypto.randomUUID();
    aoMudar((anterior) => ({
      ...anterior,
      urlDigitada: "",
      fotos: [
        ...anterior.fotos,
        { id, nome: "", situacao: "pronta", imagem: { tipo: "url", url }, url },
      ],
    }));
    setAnuncio("Foto adicionada.");
  }

  const idErro = `${idArquivo}-erro`;
  const idAjuda = `${idArquivo}-ajuda`;
  const idAvisos = `${idArquivo}-avisos`;
  const idErroUrl = `${idUrl}-erro`;
  const cheio = fotos.length >= FOTOS_MAX;
  const juntar = (...ids: (string | null)[]) => ids.filter(Boolean).join(" ") || undefined;

  return (
    <fieldset ref={raiz} className="produto-form__imagem" disabled={desabilitado}>
      <legend className="campo__rotulo">Fotos do produto</legend>
      {erro ? (
        <p id={idErro} className="campo__erro">
          {erro}
        </p>
      ) : null}

      <div className="campo">
        <label className="campo__rotulo" htmlFor={idArquivo}>
          Escolher fotos (JPG, PNG ou WebP, até 5 MB cada)
        </label>
        <input
          id={idArquivo}
          type="file"
          multiple
          className="produto-form__arquivo"
          accept={TIPOS_ACEITOS}
          aria-invalid={erro || avisos.length ? true : undefined}
          aria-describedby={juntar(erro ? idErro : null, avisos.length ? idAvisos : null, idAjuda)}
          onChange={escolher}
        />
        <p id={idAjuda} className="campo__ajuda">
          {fotos.length} de {FOTOS_MAX} fotos.{" "}
          {cheio
            ? "Exclua uma para adicionar outra."
            : "Pode escolher várias de uma vez; elas são enviadas sozinhas."}{" "}
          As mudanças nas fotos valem depois de salvar o produto.
        </p>
        {avisos.length > 0 ? (
          <div id={idAvisos} role="alert">
            {avisos.map((aviso, i) => (
              <p key={`${i}-${aviso}`} className="campo__erro">
                {aviso}
              </p>
            ))}
          </div>
        ) : null}
      </div>

      {fotos.length > 0 ? (
        <ul className="fotos-form" aria-label="Fotos escolhidas">
          {fotos.map((foto, i) => {
            const posicao = i + 1;
            const src = previas[foto.id] ?? urlSeguraParaPrevia(foto.url);
            const enviandoAgora = foto.situacao === "enviando" && progresso?.id === foto.id;
            return (
              <li key={foto.id} className="fotos-form__item" data-foto={foto.id} tabIndex={-1}>
                <div className="fotos-form__quadro">
                  {src && !semPrevia.includes(src) ? (
                    <img
                      className="fotos-form__imagem"
                      src={src}
                      alt={`Prévia da foto ${posicao}`}
                      referrerPolicy="no-referrer"
                      onError={() => setSemPrevia((s) => [...s, src])}
                    />
                  ) : foto.situacao === "pronta" ? (
                    <p className="campo__erro">
                      {foto.imagem?.tipo === "url"
                        ? "A prévia não carregou. Confira o endereço."
                        : "A prévia não carregou."}
                    </p>
                  ) : (
                    <p className="campo__ajuda">{foto.nome}</p>
                  )}
                  <button
                    type="button"
                    className="fotos-form__excluir"
                    aria-label={`Excluir foto ${posicao}`}
                    title="Excluir foto"
                    onClick={() => excluir(foto, posicao)}
                  >
                    <Icone nome="fechar" />
                  </button>
                </div>
                {foto.situacao === "enviando" ? (
                  enviandoAgora ? (
                    <progress
                      className="fotos-form__progresso"
                      max={100}
                      value={progresso.porcentagem}
                      aria-label={`Envio da foto ${posicao}`}
                    />
                  ) : (
                    <p className="campo__ajuda">Na fila…</p>
                  )
                ) : null}
                {foto.situacao === "falhou" ? (
                  <>
                    <p className="campo__erro" role="alert">
                      {foto.erro}
                    </p>
                    <button
                      type="button"
                      className="botao botao--secundario fotos-form__acao"
                      aria-label={`Tentar de novo a foto ${posicao}`}
                      onClick={() => tentarDeNovo(foto)}
                    >
                      Tentar de novo
                    </button>
                  </>
                ) : i === 0 ? (
                  <p className="fotos-form__principal">Principal</p>
                ) : (
                  <button
                    type="button"
                    className="botao botao--secundario fotos-form__acao"
                    aria-label={`Tornar principal a foto ${posicao}`}
                    onClick={() => tornarPrincipal(foto)}
                  >
                    Tornar principal
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="fotos-form__oculto" aria-live="polite">
        {anuncio}
      </p>

      <div className="campo">
        <label className="campo__rotulo" htmlFor={idUrl}>
          Ou use o endereço de uma foto (HTTPS)
        </label>
        <div className="fotos-form__endereco">
          <input
            id={idUrl}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            className="campo__entrada"
            placeholder="https://"
            value={valor.urlDigitada}
            aria-invalid={erroUrl ? true : undefined}
            aria-describedby={juntar(erroUrl ? idErroUrl : null, erro ? idErro : null)}
            onChange={(e) => {
              const urlDigitada = e.target.value;
              setErroUrl(null);
              aoMudar((anterior) => ({ ...anterior, urlDigitada }));
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault(); // Enter adiciona a foto; não salva o produto
              adicionarEndereco();
            }}
          />
          <button type="button" className="botao botao--secundario" onClick={adicionarEndereco}>
            Adicionar endereço
          </button>
        </div>
        {erroUrl ? (
          <p id={idErroUrl} className="campo__erro" role="alert">
            {erroUrl}
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}
