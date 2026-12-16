/**
 * Conversa no WhatsApp com mensagem pronta (RN-31, RN-32). A mensagem sempre **pergunta**:
 * o site inicia uma consulta, não registra pedido, reserva nem venda (RN-33, RN-34).
 */
import { linkWhatsapp } from "../componentes/navegacao/linksDaLoja";
import type { DadosLojaLinks } from "../componentes/navegacao/linksDaLoja";
import { formatarPreco } from "./formatos";

interface ProdutoDaMensagem {
  nome: string;
  preco: string;
  categoria: { nome: string };
}

export function mensagemDoCartao(produto: ProdutoDaMensagem): string {
  return `Olá! Tenho interesse no produto ${produto.nome} (${formatarPreco(produto.preco)}). Ele está disponível?`;
}

export function mensagemDoProduto(produto: ProdutoDaMensagem): string {
  return (
    `Olá! Tenho interesse no produto ${produto.nome}, da categoria ${produto.categoria.nome}, ` +
    `anunciado por ${formatarPreco(produto.preco)}. Ele está disponível? ` +
    "Posso receber por entrega ou retirar na loja? Quais são as formas de pagamento?"
  );
}

/** Link oficial da loja (validado em linksDaLoja) com o texto em `text`, codificado com %20. */
export function linkConversa(loja: DadosLojaLinks | null, mensagem: string): string | null {
  const base = loja ? linkWhatsapp(loja) : null;
  if (!base) return null;
  const url = new URL(base);
  url.searchParams.delete("text");
  const separador = url.search ? "&" : "?";
  return `${url.origin}${url.pathname}${url.search}${separador}text=${encodeURIComponent(mensagem)}`;
}
