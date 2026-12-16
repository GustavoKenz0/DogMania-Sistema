import type { DadosLojaLinks } from "../componentes/navegacao/linksDaLoja";
import { linkWhatsapp } from "../componentes/navegacao/linksDaLoja";

/** Atalho geral de contato, sem produto (RF-CLI-07, RF-CLI-09). */
export function ContatoLoja({ loja }: { loja: DadosLojaLinks | null }) {
  const link = loja ? linkWhatsapp(loja) : null;
  if (!link) return null;
  return (
    <a className="botao botao--secundario" href={link} target="_blank" rel="noopener noreferrer">
      Falar com a loja no WhatsApp
    </a>
  );
}
