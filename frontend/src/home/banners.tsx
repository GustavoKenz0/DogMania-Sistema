/**
 * Banners do carrossel (RN-46): as fotos do site anterior (Unsplash, licença Unsplash; créditos em
 * public/banners/CREDITOS.md), servidas pelo próprio site. Cada foto tem descrição em texto para
 * leitores de tela. Os destinos são internos e não citam categorias fixas (as categorias vêm do cadastro, F02).
 */
import { urlCatalogo } from "../componentes/navegacao/filtrosCatalogo";

export interface Banner {
  id: string;
  /** Selo acima do título, como no site anterior. */
  sobretitulo: string;
  titulo: string;
  /** Linha em azul logo abaixo do título. */
  destaque: string;
  texto: string;
  /** Cor do selo (classes em home.css). */
  tema: "azul" | "amarelo" | "claro";
  /** Quanto a foto anda para a esquerda em tela larga, em % da largura: o animal sai de trás do cartão. */
  desvio: number;
  /** Nome da foto em public/banners, sem largura nem extensão (ver srcsetBanner). */
  foto: string;
  /** Texto alternativo da foto. */
  descricao: string;
  destino: { rotulo: string; para: string };
}

/**
 * Larguras geradas de cada foto (WebP, qualidade 80, a partir do original 2000 × 1000). O navegador
 * escolhe a menor que cobre a tela: no celular, a de 1280 px (cerca de 119 KB) em vez dos 471 KB do
 * JPG original. Só essa troca levou a home no celular (4G lento) de 5,0 s para 3,1 s; com a logo em
 * WebP e o painel em pacote separado, ficou abaixo dos 3 s do RNF-05 (docs/backlog/desempenho-2026-12-18.md).
 */
export const LARGURAS_BANNER = [640, 960, 1280, 1600, 2000] as const;

/** Tamanho ocupado pelo banner: a largura da página, limitada a --largura-maxima (80rem). */
export const TAMANHOS_BANNER = "(min-width: 80rem) 80rem, 100vw";

/** A maior largura, usada no src (navegador sem suporte a srcset). */
export const LARGURA_MAXIMA_BANNER = 2000;

export const urlBanner = (foto: string, largura: number) => `/banners/${foto}-${largura}.webp`;

export const srcsetBanner = (foto: string) =>
  LARGURAS_BANNER.map((w) => `${urlBanner(foto, w)} ${w}w`).join(", ");

export const BANNERS: readonly Banner[] = [
  {
    id: "brinquedos",
    sobretitulo: "Brinquedos",
    titulo: "Hora de brincar",
    destaque: "Bolas, cordas e mais",
    texto: "Diversão para o seu pet gastar energia e brincar junto com você.",
    tema: "amarelo",
    desvio: 24,
    foto: "banner-1",
    descricao: "Cachorro dentro da piscina, com as patas na borda, indo pegar uma bolinha de tênis.",
    destino: { rotulo: "Ver brinquedos", para: urlCatalogo({ busca: "brinquedo" }) },
  },
  {
    id: "racao",
    sobretitulo: "Rações e petiscos",
    titulo: "Nutrição completa",
    destaque: "Atendimento em Maringá",
    texto: "Rações para cães e gatos, com atendimento próximo de você.",
    tema: "azul",
    desvio: 19,
    foto: "banner-2",
    descricao: "Cachorro marrom e branco comendo ração de um pote.",
    destino: { rotulo: "Ver rações", para: urlCatalogo({ busca: "ração" }) },
  },
  {
    id: "loja",
    sobretitulo: "Dogmania Pet Shop",
    titulo: "Tudo para o seu pet",
    destaque: "Cães, gatos e muito mais",
    texto: "Produtos para cães, gatos, pássaros, peixes e outros pets. Escolha no site e combine pelo WhatsApp.",
    tema: "claro",
    desvio: 19,
    foto: "banner-3",
    descricao: "Gato curioso espiando por um buraco numa caixa de papelão.",
    destino: { rotulo: "Ver o catálogo", para: urlCatalogo({}) },
  },
];
