/**
 * Banners próprios do carrossel (RN-46): ilustrações simples em SVG com as cores da logo, sem fotos
 * nem marcas de terceiros. Cada banner tem descrição em texto para leitores de tela.
 * Os destinos são internos e não citam categorias fixas (as categorias vêm do cadastro, F02).
 */
import type { JSX } from "react";
import { CAMINHO_LOGO } from "../componentes/navegacao/Cabecalho";
import { urlCatalogo } from "../componentes/navegacao/filtrosCatalogo";

interface PropsIlustracao {
  descricao: string;
}

export interface Banner {
  id: string;
  /** Selo acima do título, como no site anterior. */
  sobretitulo: string;
  titulo: string;
  /** Linha em azul logo abaixo do título. */
  destaque: string;
  texto: string;
  /** Cor do fundo da arte e do selo (classes em home.css). */
  tema: "azul" | "amarelo" | "claro";
  descricao: string;
  destino: { rotulo: string; para: string };
  Ilustracao: (props: PropsIlustracao) => JSX.Element;
}

// Mesmos valores de --cor-marca-azul e --cor-marca-amarelo (tokens.css); var() não vale em atributo SVG.
const AZUL = "#09328f";
const AMARELO = "#f5be2b";
const BRANCO = "#ffffff";

function Pegada({ x, y, escala = 1, cor }: { x: number; y: number; escala?: number; cor: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${escala})`} fill={cor}>
      <ellipse cx="0" cy="8" rx="9" ry="7" />
      <circle cx="-9" cy="-4" r="3.6" />
      <circle cx="-3" cy="-9" r="3.6" />
      <circle cx="4" cy="-9" r="3.6" />
      <circle cx="10" cy="-4" r="3.6" />
    </g>
  );
}

/** Logo oficial (RN-46) num cartão branco, com pegadas nas cores da marca. */
function LogoComPegadas({ descricao }: PropsIlustracao) {
  return (
    <svg className="banner-ilustracao" role="img" aria-label={descricao} viewBox="0 0 320 220">
      <circle cx="160" cy="110" r="104" fill={AMARELO} />
      <rect x="44" y="44" width="232" height="152" rx="20" fill={BRANCO} />
      <image href={CAMINHO_LOGO} x="56" y="52" width="208" height="137" preserveAspectRatio="xMidYMid meet" />
      <Pegada x={36} y={196} escala={0.9} cor={BRANCO} />
      <Pegada x={282} y={190} escala={0.8} cor={AZUL} />
      <Pegada x={292} y={34} escala={0.7} cor={AMARELO} />
    </svg>
  );
}

function PoteDeRacao({ descricao }: PropsIlustracao) {
  return (
    <svg className="banner-ilustracao" role="img" aria-label={descricao} viewBox="0 0 320 220">
      <circle cx="160" cy="110" r="96" fill={AMARELO} />
      <g fill={AZUL}>
        <circle cx="122" cy="104" r="11" />
        <circle cx="146" cy="94" r="11" />
        <circle cx="170" cy="98" r="11" />
        <circle cx="194" cy="94" r="11" />
        <circle cx="134" cy="84" r="10" />
        <circle cx="182" cy="80" r="10" />
        <circle cx="158" cy="76" r="10" />
      </g>
      <path d="M88 108h144l-18 70H106Z" fill={AZUL} />
      <rect x="80" y="100" width="160" height="16" rx="8" fill={AZUL} />
      <Pegada x={160} y={146} escala={1.1} cor={AMARELO} />
      <g transform="rotate(-20 262 176)">
        <rect x="236" y="170" width="52" height="14" rx="7" fill={BRANCO} stroke={AZUL} strokeWidth="4" />
        <circle cx="236" cy="170" r="10" fill={BRANCO} stroke={AZUL} strokeWidth="4" />
        <circle cx="236" cy="186" r="10" fill={BRANCO} stroke={AZUL} strokeWidth="4" />
        <circle cx="288" cy="170" r="10" fill={BRANCO} stroke={AZUL} strokeWidth="4" />
        <circle cx="288" cy="186" r="10" fill={BRANCO} stroke={AZUL} strokeWidth="4" />
      </g>
    </svg>
  );
}

function BolaECorda({ descricao }: PropsIlustracao) {
  return (
    <svg className="banner-ilustracao" role="img" aria-label={descricao} viewBox="0 0 320 220">
      <circle cx="116" cy="118" r="70" fill={AMARELO} stroke={AZUL} strokeWidth="8" />
      <path d="M58 82c40 24 80 24 116 0M58 154c40-24 80-24 116 0" fill="none" stroke={AZUL} strokeWidth="7" />
      <g fill="none" stroke={AZUL} strokeWidth="14" strokeLinecap="round">
        <path d="M206 64c30 20 50 60 40 104" />
      </g>
      <g fill={AZUL}>
        <circle cx="200" cy="58" r="16" />
        <circle cx="244" cy="176" r="16" />
      </g>
      <Pegada x={286} y={60} escala={0.8} cor={AZUL} />
      <Pegada x={276} y={120} escala={0.7} cor={AMARELO} />
      <Pegada x={40} y={200} escala={0.7} cor={AZUL} />
    </svg>
  );
}

export const BANNERS: readonly Banner[] = [
  {
    id: "loja",
    sobretitulo: "Dogmania Pet Shop",
    titulo: "Tudo para o seu pet",
    destaque: "Atendimento em Maringá",
    texto: "Produtos para cães, gatos, pássaros, peixes e outros pets. Escolha no site e combine pelo WhatsApp.",
    tema: "azul",
    descricao:
      "Logo da Dogmania Pet Shop, com a cabeça de cachorro em traço azul, num cartão branco sobre um círculo amarelo, com pegadas de patinhas ao redor.",
    destino: { rotulo: "Ver o catálogo", para: urlCatalogo({}) },
    Ilustracao: LogoComPegadas,
  },
  {
    id: "racao",
    sobretitulo: "Rações e petiscos",
    titulo: "Nutrição completa",
    destaque: "Para cães e gatos",
    texto: "Alimentação para o dia a dia do seu companheiro.",
    tema: "amarelo",
    descricao:
      "Ilustração de um pote azul-marinho cheio de ração, com uma pegada amarela e um osso branco ao lado, sobre um círculo amarelo.",
    destino: { rotulo: "Ver rações", para: urlCatalogo({ busca: "ração" }) },
    Ilustracao: PoteDeRacao,
  },
  {
    id: "brinquedos",
    sobretitulo: "Brinquedos",
    titulo: "Hora de brincar",
    destaque: "Bolas, cordas e mais",
    texto: "Diversão para gastar energia e brincar junto.",
    tema: "claro",
    descricao:
      "Ilustração de uma bola amarela com listras azul-marinho e um brinquedo de corda azul-marinho, com pegadas de patinhas ao redor.",
    destino: { rotulo: "Ver brinquedos", para: urlCatalogo({ busca: "brinquedo" }) },
    Ilustracao: BolaECorda,
  },
];
