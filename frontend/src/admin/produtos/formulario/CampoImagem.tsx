import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useSessaoAdmin } from "../../ContextoSessao";
import { desfechoDoEnvio } from "./desfecho";
import type { ImagemFormulario } from "./estadoFormulario";
import {
  TIPOS_ACEITOS,
  formatarTamanho,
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
  valor: ImagemFormulario;
  /** Sempre por função: o envio termina depois e não pode usar um valor antigo. */
  aoMudar: (atualizar: (anterior: ImagemFormulario) => ImagemFormulario) => void;
  /** Erro da validação do formulário ou do servidor (422) para a imagem. */
  erro?: string;
  desabilitado?: boolean;
}

interface ArquivoLocal {
  nome: string;
  tamanho: number;
  previa: string;
  arquivo: File;
}

const ALT_PREVIA = "Prévia da imagem do produto";
/** A prévia por endereço espera a digitação parar, para não pedir um endereço a cada tecla. */
const ESPERA_PREVIA_MS = 500;

/**
 * Imagem do produto (F13, RN-14): arquivo JPG/PNG/WebP até 5 MB com prévia local antes do
 * envio, ou endereço HTTPS. O produto só usa o arquivo depois que o servidor devolve a chave.
 */
export function CampoImagem({ idArquivo, idUrl, valor, aoMudar, erro, desabilitado }: Props) {
  const { sessao, perdeuAcesso } = useSessaoAdmin();
  const entradaArquivo = useRef<HTMLInputElement>(null);
  const envioAtual = useRef<AbortController | null>(null);
  const escolhaAtual = useRef(0);
  const [local, setLocal] = useState<ArquivoLocal | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [falhaEnvio, setFalhaEnvio] = useState<string | null>(null);
  const [progresso, setProgresso] = useState(0);
  const [urlSemPrevia, setUrlSemPrevia] = useState<string | null>(null);
  const [urlPrevia, setUrlPrevia] = useState(valor.url);

  useEffect(() => {
    const relogio = window.setTimeout(() => setUrlPrevia(valor.url), ESPERA_PREVIA_MS);
    return () => window.clearTimeout(relogio);
  }, [valor.url]);

  // Sair da tela cancela o envio em andamento.
  useEffect(() => () => envioAtual.current?.abort(), []);

  function cancelarEnvio() {
    envioAtual.current?.abort();
    envioAtual.current = null;
  }

  function trocarModo(modo: ImagemFormulario["modo"]) {
    cancelarEnvio();
    aoMudar((anterior) => ({
      ...anterior,
      modo,
      envio: anterior.envio === "enviando" ? "escolhido" : anterior.envio,
    }));
  }

  function removerArquivo() {
    cancelarEnvio();
    escolhaAtual.current += 1;
    setLocal(null);
    setErroArquivo(null);
    setFalhaEnvio(null);
    if (entradaArquivo.current) entradaArquivo.current.value = "";
    aoMudar((anterior) => ({ ...anterior, envio: "nenhum" }));
  }

  async function escolher(evento: ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    cancelarEnvio();
    const escolha = ++escolhaAtual.current;
    setLocal(null);
    setFalhaEnvio(null);
    setErroArquivo(null);
    aoMudar((anterior) => ({ ...anterior, envio: "nenhum" }));
    if (!arquivo) return;

    const problema = await verificarArquivoImagem(arquivo);
    if (escolha !== escolhaAtual.current) return; // outro arquivo foi escolhido nesse meio tempo
    if (problema) {
      setErroArquivo(problema);
      return;
    }
    let previa: string;
    try {
      previa = await lerComoDataUrl(arquivo);
    } catch {
      if (escolha === escolhaAtual.current) setErroArquivo("Não foi possível ler o arquivo. Escolha-o de novo.");
      return;
    }
    if (escolha !== escolhaAtual.current) return;
    setLocal({ nome: arquivo.name, tamanho: arquivo.size, previa, arquivo });
    aoMudar((anterior) => ({ ...anterior, envio: "escolhido" }));
  }

  async function enviar() {
    if (!local || envioAtual.current) return;
    const controle = new AbortController();
    envioAtual.current = controle;
    setFalhaEnvio(null);
    setProgresso(0);
    aoMudar((anterior) => ({ ...anterior, envio: "enviando" }));
    try {
      const arquivo = await reduzirParaEnvio(local.arquivo);
      if (controle.signal.aborted) return;
      const enviada = await enviarImagem(sessao.csrf_token, arquivo, {
        aoProgresso: setProgresso,
        sinal: controle.signal,
      });
      aoMudar((anterior) => ({ ...anterior, enviada, envio: "nenhum" }));
    } catch (falha) {
      if (controle.signal.aborted) return;
      const desfecho = desfechoDoEnvio(falha);
      if (desfecho.tipo === "sem_acesso") {
        perdeuAcesso();
        return;
      }
      setFalhaEnvio(desfecho.mensagem);
      aoMudar((anterior) => ({ ...anterior, envio: "escolhido" }));
    } finally {
      if (envioAtual.current === controle) envioAtual.current = null;
    }
  }

  const idErroGeral = `${idArquivo}-erro`;
  const idErroLocal = `${idArquivo}-erro-arquivo`;
  const idAjudaArquivo = `${idArquivo}-ajuda`;
  const idPreviaFalhou = `${idUrl}-previa`;
  const descritoresArquivo = [erro ? idErroGeral : null, erroArquivo ? idErroLocal : null, idAjudaArquivo]
    .filter(Boolean)
    .join(" ");

  const urlValida = valor.modo === "url" && !validarUrlImagem(urlPrevia);
  const previaUrl = urlValida ? urlSeguraParaPrevia(urlPrevia) : null;
  const previaArquivo =
    valor.modo === "arquivo"
      ? (local?.previa ?? (valor.enviada ? urlSeguraParaPrevia(valor.enviada.url) : null))
      : null;
  const situacao =
    valor.envio === "enviando" ? "enviando…" : valor.envio === "escolhido" ? "ainda não enviada" : "enviada";

  return (
    <fieldset className="produto-form__imagem" disabled={desabilitado}>
      <legend className="campo__rotulo">Imagem do produto</legend>
      <div className="produto-form__opcoes" role="radiogroup" aria-label="Como informar a imagem">
        <label className="produto-form__opcao">
          <input
            type="radio"
            name={`${idArquivo}-modo`}
            checked={valor.modo === "arquivo"}
            onChange={() => trocarModo("arquivo")}
          />
          Enviar arquivo
        </label>
        <label className="produto-form__opcao">
          <input
            type="radio"
            name={`${idArquivo}-modo`}
            checked={valor.modo === "url"}
            onChange={() => trocarModo("url")}
          />
          Usar endereço (HTTPS)
        </label>
      </div>

      {erro ? (
        <p id={idErroGeral} className="campo__erro">
          {erro}
        </p>
      ) : null}

      {valor.modo === "arquivo" ? (
        <div className="campo">
          <label className="campo__rotulo" htmlFor={idArquivo}>
            Arquivo de imagem (JPG, PNG ou WebP, até 5 MB)
          </label>
          <input
            ref={entradaArquivo}
            id={idArquivo}
            type="file"
            className="produto-form__arquivo"
            accept={TIPOS_ACEITOS}
            aria-invalid={erro || erroArquivo ? true : undefined}
            aria-describedby={descritoresArquivo}
            onChange={escolher}
          />
          <p id={idAjudaArquivo} className="campo__ajuda">
            Confira a prévia e clique em “Enviar imagem”. A loja converte a imagem para WebP.
          </p>
          {erroArquivo ? (
            <p id={idErroLocal} className="campo__erro">
              {erroArquivo}
            </p>
          ) : null}
          {previaArquivo ? (
            <img className="produto-form__previa" src={previaArquivo} alt={ALT_PREVIA} />
          ) : null}
          {local ? (
            <>
              <p className="campo__ajuda">
                {local.nome} · {formatarTamanho(local.tamanho)} · {situacao}
              </p>
              {valor.envio === "enviando" ? (
                <div className="produto-form__progresso">
                  <progress max={100} value={progresso} aria-label="Progresso do envio" />
                  <span aria-hidden="true">{progresso}%</span>
                </div>
              ) : null}
              <div className="produto-form__botoes">
                {valor.envio === "escolhido" ? (
                  <button type="button" className="botao" onClick={enviar}>
                    Enviar imagem
                  </button>
                ) : null}
                <button type="button" className="botao botao--secundario" onClick={removerArquivo}>
                  Remover arquivo
                </button>
              </div>
            </>
          ) : valor.enviada ? (
            <p className="campo__ajuda">Imagem atual.</p>
          ) : null}
          <div aria-live="polite">
            {local && valor.envio === "enviando" ? <p className="campo__ajuda">Enviando a imagem…</p> : null}
            {local && valor.envio === "nenhum" && valor.enviada ? (
              <p className="aviso aviso--sucesso">
                Imagem enviada.
              </p>
            ) : null}
          </div>
          {falhaEnvio ? (
            <p className="mensagem-erro" role="alert">
              {falhaEnvio}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="campo">
          <label className="campo__rotulo" htmlFor={idUrl}>
            Endereço da imagem (HTTPS)
          </label>
          <input
            id={idUrl}
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            className="campo__entrada"
            placeholder="https://"
            value={valor.url}
            aria-invalid={erro ? true : undefined}
            aria-describedby={
              [erro ? idErroGeral : null, previaUrl && urlSemPrevia === urlPrevia ? idPreviaFalhou : null]
                .filter(Boolean)
                .join(" ") || undefined
            }
            onBlur={() => setUrlPrevia(valor.url)}
            onChange={(e) => {
              const url = e.target.value;
              aoMudar((anterior) => ({ ...anterior, url }));
            }}
          />
          {/* Espaço fixo: a prévia que surge não empurra o botão de salvar (sem salto de layout). */}
          <div className="produto-form__quadro">
            {previaUrl ? (
              urlSemPrevia === urlPrevia ? (
                <p id={idPreviaFalhou} className="campo__erro" role="status">
                  A prévia não carregou. Confira o endereço.
                </p>
              ) : (
                <img
                  key={previaUrl}
                  className="produto-form__previa"
                  src={previaUrl}
                  alt={ALT_PREVIA}
                  referrerPolicy="no-referrer"
                  onError={() => setUrlSemPrevia(urlPrevia)}
                />
              )
            ) : (
              <p className="campo__ajuda">A prévia aparece aqui quando o endereço estiver completo.</p>
            )}
          </div>
        </div>
      )}
    </fieldset>
  );
}
