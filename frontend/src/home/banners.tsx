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
  /** Foto em public/banners (2000 × 1000). */
  imagem: string;
  /** Texto alternativo da foto. */
  descricao: string;
  destino: { rotulo: string; para: string };
}

export const BANNERS: readonly Banner[] = [
  {
    id: "brinquedos",
    sobretitulo: "Brinquedos",
    titulo: "Hora de brincar",
    destaque: "Bolas, cordas e mais",
    texto: "Diversão para o seu pet gastar energia e brincar junto com você.",
    tema: "amarelo",
    imagem: "/banners/banner-1.jpg",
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
    imagem: "/banners/banner-2.jpg",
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
    imagem: "/banners/banner-3.jpg",
    descricao: "Gato curioso espiando por um buraco numa caixa de papelão.",
    destino: { rotulo: "Ver o catálogo", para: urlCatalogo({}) },
  },
];
