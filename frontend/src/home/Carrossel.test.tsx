import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BANNERS } from "./banners";
import { Carrossel } from "./Carrossel";

function simularMovimentoReduzido(reduzido: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (consulta: string) =>
      ({
        matches: reduzido && consulta.includes("prefers-reduced-motion"),
        media: consulta,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList,
  );
}

function abrir() {
  render(
    <MemoryRouter>
      <Carrossel banners={BANNERS} />
    </MemoryRouter>,
  );
  return screen.getByRole("region", { name: "Novidades da Dogmania" });
}

/** Banners do carrossel (o <g> do SVG também tem papel "group", por isso o filtro pelo roledescription). */
const banners = () => [...document.querySelectorAll<HTMLElement>("[aria-roledescription='slide']")];
const visivel = () => banners().findIndex((s) => !s.hasAttribute("hidden"));
const passar = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  simularMovimentoReduzido(false);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("carrossel da home (F01, RN-46, RN-47)", () => {
  it("tem 3 banners próprios, cada um com descrição para leitor de tela (RN-46)", () => {
    const regiao = abrir();
    expect(regiao).toHaveAttribute("aria-roledescription", "carrossel");
    expect(banners()).toHaveLength(3);
    banners().forEach((banner, i) => {
      expect(regiao).toContainElement(banner);
      expect(banner).toHaveAttribute("role", "group");
      // Nome por aria-label (o banner oculto não entra no cálculo de nome acessível).
      expect(banner).toHaveAttribute("aria-label", `${i + 1} de 3`);
      expect(within(banner).getByRole("img", { hidden: true })).toHaveAttribute("alt", BANNERS[i]?.descricao);
    });
    expect(BANNERS.every((b) => b.descricao.length > 20)).toBe(true);
  });

  it("serve cada foto no tamanho da tela e prioriza só a primeira (RNF-05)", () => {
    abrir();
    const fotos = banners().map((b) => within(b).getByRole("img", { hidden: true }));
    fotos.forEach((foto, i) => {
      const n = i + 1;
      expect(foto.getAttribute("src")).toBe(`/banners/banner-${n}-2000.webp`);
      expect(foto.getAttribute("srcset")).toBe(
        [640, 960, 1280, 1600, 2000].map((w) => `/banners/banner-${n}-${w}.webp ${w}w`).join(", "),
      );
      expect(foto.getAttribute("sizes")).toBe("(min-width: 80rem) 80rem, 100vw");
      // A proporção declarada continua a da foto (2:1), para o navegador reservar o espaço.
      expect(foto).toHaveAttribute("width", "2000");
      expect(foto).toHaveAttribute("height", "1000");
    });
    expect(fotos[0]).toHaveAttribute("fetchpriority", "high");
    expect(fotos[0]).toHaveAttribute("loading", "eager");
    for (const foto of fotos.slice(1)) {
      expect(foto).not.toHaveAttribute("fetchpriority");
      expect(foto).toHaveAttribute("loading", "lazy");
    }
  });

  it("mostra só um banner por vez e avança sozinho a cada 6 s", () => {
    abrir();
    expect(visivel()).toBe(0);
    passar(6000);
    expect(visivel()).toBe(1);
    passar(6000);
    passar(6000);
    expect(visivel()).toBe(0);
  });

  it("setas e indicadores trocam o banner e marcam o atual", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Próximo banner" }));
    expect(visivel()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Banner anterior" }));
    expect(visivel()).toBe(0);
    const indicador3 = screen.getByRole("button", { name: "Mostrar banner 3 de 3" });
    fireEvent.click(indicador3);
    expect(visivel()).toBe(2);
    expect(indicador3).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: "Mostrar banner 1 de 3" })).not.toHaveAttribute("aria-current");
  });

  it("teclado: setas para a direita e esquerda dentro do carrossel", () => {
    const regiao = abrir();
    fireEvent.keyDown(regiao, { key: "ArrowRight" });
    expect(visivel()).toBe(1);
    fireEvent.keyDown(regiao, { key: "ArrowLeft" });
    fireEvent.keyDown(regiao, { key: "ArrowLeft" });
    expect(visivel()).toBe(2);
  });

  it("ponteiro do mouse pausa e, ao sair, retoma", () => {
    const regiao = abrir();
    fireEvent.pointerEnter(regiao, { pointerType: "mouse" });
    passar(20000);
    expect(visivel()).toBe(0);
    fireEvent.pointerLeave(regiao, { pointerType: "mouse" });
    passar(6000);
    expect(visivel()).toBe(1);
  });

  it("foco dentro pausa e, quando o foco sai, retoma", () => {
    abrir();
    const proximo = screen.getByRole("button", { name: "Próximo banner" });
    act(() => proximo.focus());
    passar(20000);
    expect(visivel()).toBe(0);
    act(() => proximo.blur());
    passar(6000);
    expect(visivel()).toBe(1);
  });

  it("toque pausa enquanto o dedo está na tela; deslizar troca o banner", () => {
    const regiao = abrir();
    fireEvent.pointerDown(regiao, { pointerType: "touch", clientX: 200 });
    passar(20000);
    expect(visivel()).toBe(0);
    fireEvent.pointerUp(regiao, { pointerType: "touch", clientX: 100 });
    expect(visivel()).toBe(1);
    passar(6000);
    expect(visivel()).toBe(2);
  });

  it("toque curto sem deslizar não troca o banner", () => {
    const regiao = abrir();
    fireEvent.pointerDown(regiao, { pointerType: "touch", clientX: 200 });
    fireEvent.pointerUp(regiao, { pointerType: "touch", clientX: 195 });
    expect(visivel()).toBe(0);
  });

  it("botão Pausar banners para de vez até Retomar (RNF-30)", () => {
    abrir();
    const pausar = screen.getByRole("button", { name: "Pausar banners" });
    fireEvent.click(pausar);
    expect(screen.getByRole("button", { name: "Retomar banners" })).toBe(pausar);
    passar(30000);
    expect(visivel()).toBe(0);
    fireEvent.click(pausar);
    passar(6000);
    expect(visivel()).toBe(1);
  });

  it("leitor de tela só é avisado da troca quando não está avançando sozinho", () => {
    abrir();
    const trilho = screen.getByTestId("trilho-carrossel");
    expect(trilho).toHaveAttribute("aria-live", "off");
    fireEvent.click(screen.getByRole("button", { name: "Pausar banners" }));
    expect(trilho).toHaveAttribute("aria-live", "polite");
  });

  it("com menos movimento não avança sozinho, mas os controles funcionam (RNF-30)", () => {
    simularMovimentoReduzido(true);
    abrir();
    passar(30000);
    expect(visivel()).toBe(0);
    expect(screen.getByRole("button", { name: "Retomar banners" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Próximo banner" }));
    expect(visivel()).toBe(1);
  });

  it("setas com o foco no link do banner levam o foco ao novo banner, e a pausa solta ao sair (B1, WCAG 2.4.3)", () => {
    abrir();
    const link = screen.getByRole("link", { name: BANNERS[0]?.destino.rotulo });
    act(() => link.focus());
    fireEvent.keyDown(link, { key: "ArrowRight" });
    expect(visivel()).toBe(1);
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole("link", { name: BANNERS[1]?.destino.rotulo }));
    act(() => (document.activeElement as HTMLElement).blur());
    passar(6000);
    expect(visivel()).toBe(2);
  });

  it("deslizar com o foco no banner também leva o foco ao novo banner (B1)", () => {
    const regiao = abrir();
    const link = screen.getByRole("link", { name: BANNERS[0]?.destino.rotulo });
    act(() => link.focus());
    fireEvent.pointerDown(link, { pointerType: "touch", clientX: 200 });
    fireEvent.pointerUp(link, { pointerType: "touch", clientX: 100 });
    expect(visivel()).toBe(1);
    expect(regiao).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("seta nos controles não rouba o foco do controle", () => {
    abrir();
    const proximo = screen.getByRole("button", { name: "Próximo banner" });
    act(() => proximo.focus());
    fireEvent.keyDown(proximo, { key: "ArrowRight" });
    expect(visivel()).toBe(1);
    expect(proximo).toHaveFocus();
  });

  it("ponteiro que sai arrastando não deixa o próximo foco de teclado sem pausa (S3)", () => {
    const regiao = abrir();
    fireEvent.pointerDown(regiao, { pointerType: "mouse" });
    fireEvent.pointerLeave(regiao, { pointerType: "mouse" });
    act(() => screen.getByRole("button", { name: "Próximo banner" }).focus());
    passar(20000);
    expect(visivel()).toBe(0);
  });

  it("ordem de foco igual à visual: Pausar, conteúdo do banner, depois setas e indicadores (S1)", () => {
    const regiao = abrir();
    const focaveis = [...regiao.querySelectorAll<HTMLElement>("button, a[href]")].filter((el) => !el.closest("[hidden]"));
    const nomes = focaveis.map((el) => el.textContent?.trim());
    expect(nomes[0]).toBe("Pausar banners");
    expect(nomes[1]).toBe(BANNERS[0]?.destino.rotulo);
    expect(nomes.slice(2)).toEqual([
      "Banner anterior",
      "Mostrar banner 1 de 3",
      "Mostrar banner 2 de 3",
      "Mostrar banner 3 de 3",
      "Próximo banner",
    ]);
  });

  it("cada banner tem um link de ação interno", () => {
    abrir();
    for (const banner of BANNERS) expect(banner.destino.para.startsWith("/")).toBe(true);
    expect(screen.getByRole("link", { name: BANNERS[0]?.destino.rotulo })).toHaveAttribute(
      "href",
      BANNERS[0]?.destino.para,
    );
  });
});
