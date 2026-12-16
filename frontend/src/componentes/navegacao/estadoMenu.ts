/**
 * Estado do menu de categorias (F02). `listaAberta` é a lista da tela estreita (botão "Categorias");
 * `categoriaAberta` é o painel de subcategorias aberto (só um por vez).
 */
export interface EstadoMenu {
  listaAberta: boolean;
  categoriaAberta: string | null;
}

export type AcaoMenu =
  | { tipo: "alternarLista" }
  | { tipo: "abrirCategoria"; id: string }
  | { tipo: "alternarCategoria"; id: string }
  | { tipo: "fecharCategoria"; id: string }
  | { tipo: "escape" }
  | { tipo: "fecharTudo" };

export const estadoInicialMenu: EstadoMenu = { listaAberta: false, categoriaAberta: null };

function proximoEstado(estado: EstadoMenu, acao: AcaoMenu): EstadoMenu {
  switch (acao.tipo) {
    case "alternarLista":
      return estado.listaAberta ? estadoInicialMenu : { ...estado, listaAberta: true };
    case "abrirCategoria":
      return { ...estado, categoriaAberta: acao.id };
    case "alternarCategoria":
      return { ...estado, categoriaAberta: estado.categoriaAberta === acao.id ? null : acao.id };
    case "fecharCategoria":
      return estado.categoriaAberta === acao.id ? { ...estado, categoriaAberta: null } : estado;
    case "escape":
      return estado.categoriaAberta ? { ...estado, categoriaAberta: null } : estadoInicialMenu;
    case "fecharTudo":
      return estadoInicialMenu;
  }
}

export function reduzirMenu(estado: EstadoMenu, acao: AcaoMenu): EstadoMenu {
  const novo = proximoEstado(estado, acao);
  const igual = novo.listaAberta === estado.listaAberta && novo.categoriaAberta === estado.categoriaAberta;
  return igual ? estado : novo;
}

export function fundoEscurecido(estado: EstadoMenu): boolean {
  return estado.listaAberta || estado.categoriaAberta !== null;
}
