import { useRef } from "react";
import { flushSync } from "react-dom";
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent } from "react";
import { Link } from "react-router-dom";
import { Icone } from "../componentes/icones/Icone";
import { useMenosMovimento } from "../hooks/useMenosMovimento";
import { LARGURA_MAXIMA_BANNER, TAMANHOS_BANNER, srcsetBanner, urlBanner } from "./banners";
import type { Banner } from "./banners";
import { useCarrossel } from "./useCarrossel";

interface Props {
  banners: readonly Banner[];
}

/** Distância mínima, em px, para um toque contar como deslizar. */
const DESLIZE_MINIMO = 40;

/**
 * Carrossel da home (F01, RN-47, RNF-30), no padrão "carousel" da WAI-ARIA APG: botão de pausa,
 * setas, indicadores e teclado. Ponteiro, foco e toque pausam; ao terminar a interação, o avanço retoma.
 */
export function Carrossel({ banners }: Props) {
  const menosMovimento = useMenosMovimento();
  const c = useCarrossel(banners.length, { movimentoReduzido: menosMovimento });
  const inicioToque = useRef<number | null>(null);
  // Foco que vem de clique ou toque não deve prender a pausa depois que o ponteiro sai (RN-47).
  const focoPorPonteiro = useRef(false);
  const trilho = useRef<HTMLDivElement>(null);
  const total = banners.length;

  /**
   * Troca de banner sem perder o foco (WCAG 2.4.3): se o foco está no banner que vai sumir, ele passa
   * para o link do novo banner. Vindo de toque, o novo foco não segura a pausa (RN-47).
   */
  function trocar(mudar: () => void, porPonteiro = false) {
    const elemento = trilho.current;
    if (!elemento?.contains(document.activeElement)) {
      mudar();
      return;
    }
    flushSync(mudar);
    const atual = elemento.querySelector<HTMLElement>("[aria-roledescription='slide']:not([hidden])");
    focoPorPonteiro.current = porPonteiro;
    (atual?.querySelector<HTMLElement>("a[href]") ?? atual)?.focus();
    focoPorPonteiro.current = false;
  }

  function aoPressionar(evento: PointerEvent) {
    focoPorPonteiro.current = true;
    if (evento.pointerType === "mouse") return;
    inicioToque.current = evento.clientX;
    c.pausar("toque");
  }

  function aoSoltar(evento: PointerEvent) {
    focoPorPonteiro.current = false; // o foco do clique já aconteceu no pointerdown
    if (evento.pointerType === "mouse") return;
    const inicio = inicioToque.current;
    inicioToque.current = null;
    if (inicio !== null) {
      const deslocamento = evento.clientX - inicio;
      if (deslocamento <= -DESLIZE_MINIMO) trocar(c.proximo, true);
      else if (deslocamento >= DESLIZE_MINIMO) trocar(c.anterior, true);
    }
    c.retomar("toque");
  }

  function aoTeclar(evento: KeyboardEvent) {
    if (evento.key === "ArrowRight") trocar(c.proximo);
    else if (evento.key === "ArrowLeft") trocar(c.anterior);
    else return;
    evento.preventDefault();
  }

  function aoSairFoco(evento: FocusEvent<HTMLElement>) {
    if (!evento.currentTarget.contains(evento.relatedTarget as Node | null)) c.retomar("foco");
  }

  return (
    <section
      className="carrossel"
      aria-roledescription="carrossel"
      aria-label="Novidades da Dogmania"
      onPointerEnter={(e) => e.pointerType === "mouse" && c.pausar("ponteiro")}
      onPointerLeave={(e) => {
        focoPorPonteiro.current = false; // saiu arrastando sem soltar dentro (S3)
        if (e.pointerType === "mouse") c.retomar("ponteiro");
      }}
      onPointerDown={aoPressionar}
      onPointerUp={aoSoltar}
      onPointerCancel={() => {
        focoPorPonteiro.current = false;
        inicioToque.current = null;
        c.retomar("toque");
      }}
      onFocus={() => {
        if (focoPorPonteiro.current) focoPorPonteiro.current = false;
        else c.pausar("foco");
      }}
      onBlur={aoSairFoco}
      onKeyDown={aoTeclar}
    >
      {/* Ordem de foco = ordem visual (S1): Pausar no canto do banner, conteúdo, depois setas e indicadores. */}
      <button type="button" className="carrossel__botao carrossel__pausa" onClick={c.alternarParada}>
          {c.parado ? (
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18">
              <path d="M7 5v14l12-7Z" fill="currentColor" />
            </svg>
          ) : (
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18">
              <path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" />
            </svg>
          )}
          <span className="visualmente-oculto">{c.parado ? "Retomar banners" : "Pausar banners"}</span>
      </button>
      <div
        ref={trilho}
        className="carrossel__trilho"
        aria-live={c.avancando ? "off" : "polite"}
        data-testid="trilho-carrossel"
      >
        {banners.map((banner, i) => (
          <div
            key={banner.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} de ${total}`}
            className={`carrossel__banner carrossel__banner--${banner.tema}`}
            hidden={i !== c.indice}
            tabIndex={-1}
          >
            <div className="carrossel__fotos" style={{ "--desvio": `-${banner.desvio}%` } as CSSProperties}>
              <img
                className="carrossel__foto"
                src={urlBanner(banner.foto, LARGURA_MAXIMA_BANNER)}
                srcSet={srcsetBanner(banner.foto)}
                sizes={TAMANHOS_BANNER}
                alt={banner.descricao}
                width={2000}
                height={1000}
                loading={i === 0 ? "eager" : "lazy"}
                // Só a primeira foto é o maior conteúdo da home ao abrir (LCP); as outras ficam para depois.
                fetchPriority={i === 0 ? "high" : undefined}
                decoding="async"
              />
              {/* Mesmo arquivo, espelhado: continua o fundo no espaço que a foto deixa à direita. */}
              <img
                className="carrossel__foto carrossel__foto--continuacao"
                src={urlBanner(banner.foto, LARGURA_MAXIMA_BANNER)}
                srcSet={srcsetBanner(banner.foto)}
                sizes={TAMANHOS_BANNER}
                alt=""
                width={2000}
                height={1000}
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="carrossel__cartao">
              <p className="carrossel__selo">{banner.sobretitulo}</p>
              <p className="carrossel__titulo">{banner.titulo}</p>
              <p className="carrossel__destaque">{banner.destaque}</p>
              <p className="carrossel__descricao">{banner.texto}</p>
              <Link to={banner.destino.para} className="botao carrossel__acao">
                {banner.destino.rotulo}
              </Link>
            </div>
          </div>
        ))}
      </div>
      <div className="carrossel__controles">
        <button type="button" className="carrossel__botao carrossel__seta carrossel__seta--anterior" onClick={c.anterior}>
          <Icone nome="anterior" />
          <span className="visualmente-oculto">Banner anterior</span>
        </button>
        <div className="carrossel__indicadores">
          {banners.map((banner, i) => (
            <button
              key={banner.id}
              type="button"
              className="carrossel__indicador"
              aria-current={i === c.indice ? "true" : undefined}
              onClick={() => c.irPara(i)}
            >
              <span className="visualmente-oculto">{`Mostrar banner ${i + 1} de ${total}`}</span>
            </button>
          ))}
        </div>
        <button type="button" className="carrossel__botao carrossel__seta carrossel__seta--proxima" onClick={c.proximo}>
          <Icone nome="proximo" />
          <span className="visualmente-oculto">Próximo banner</span>
        </button>
      </div>
    </section>
  );
}
