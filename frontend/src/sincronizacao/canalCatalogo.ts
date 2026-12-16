/**
 * Aviso de "mudança confirmada" entre abas e dentro da mesma aba (F17, RF-COM-04, ADR-006).
 *
 * Uso nos Lotes 2: depois que o servidor confirmar uma escrita, chame
 * `avisarMudancaCatalogo("produtos")` (ou "categorias"). As telas que mostram esses dados usam
 * `useMudancasCatalogo` para reler do servidor. O aviso não leva dados: só `{id, tipo, em}`;
 * quem recebe sempre busca a versão do servidor, então repetir a recarga nunca repete a ação.
 */
export type TipoMudanca = "produtos" | "categorias";

interface Aviso {
  id: string;
  tipo: TipoMudanca;
  em: number;
}

interface CanalTransmissao {
  onmessage: ((evento: MessageEvent) => void) | null;
  postMessage(dados: unknown): void;
  close(): void;
}

export interface AmbienteCanal {
  /** Construtor do BroadcastChannel; ausente em navegadores antigos. */
  Canal: (new (nome: string) => CanalTransmissao) | undefined;
  /** localStorage, usado só quando não há BroadcastChannel. */
  armazenamento: Pick<Storage, "setItem" | "removeItem"> | null;
  /** Onde chega o evento "storage" (window). */
  alvoEventos: EventTarget | null;
  gerarId: () => string;
}

const NOME_CANAL = "dogmania:catalogo";
const CHAVE_ARMAZENAMENTO = "dogmania:mudanca-catalogo";
const TIPOS: ReadonlySet<string> = new Set<TipoMudanca>(["produtos", "categorias"]);
const MAXIMO_IDS_LEMBRADOS = 50;

function avisoValido(dados: unknown): dados is Aviso {
  if (typeof dados !== "object" || dados === null) return false;
  const { id, tipo, em } = dados as Record<string, unknown>;
  return typeof id === "string" && id.length > 0 && typeof tipo === "string" && TIPOS.has(tipo) && typeof em === "number";
}

export function criarCanalCatalogo(ambiente: AmbienteCanal) {
  const ouvintes = new Set<(tipo: TipoMudanca) => void>();
  const vistos: string[] = [];
  let canal: CanalTransmissao | null = null;

  function jaVisto(id: string): boolean {
    if (vistos.includes(id)) return true;
    vistos.push(id);
    if (vistos.length > MAXIMO_IDS_LEMBRADOS) vistos.shift();
    return false;
  }

  function entregar(dados: unknown) {
    if (!avisoValido(dados) || jaVisto(dados.id)) return;
    for (const ouvinte of [...ouvintes]) ouvinte(dados.tipo);
  }

  function aoArmazenar(evento: Event) {
    const { key, newValue } = evento as StorageEvent;
    if (key !== CHAVE_ARMAZENAMENTO || !newValue) return;
    try {
      entregar(JSON.parse(newValue));
    } catch {
      // Valor de outra versão ou adulterado: ignora.
    }
  }

  if (ambiente.Canal) {
    canal = new ambiente.Canal(NOME_CANAL);
    canal.onmessage = (evento) => entregar(evento.data);
  } else {
    ambiente.alvoEventos?.addEventListener("storage", aoArmazenar);
  }

  return {
    /** Chame só depois da confirmação do servidor. */
    avisar(tipo: TipoMudanca) {
      const aviso: Aviso = { id: ambiente.gerarId(), tipo, em: Date.now() };
      entregar(aviso);
      try {
        if (canal) canal.postMessage(aviso);
        else ambiente.armazenamento?.setItem(CHAVE_ARMAZENAMENTO, JSON.stringify(aviso));
      } catch {
        // Armazenamento cheio ou bloqueado: as outras abas atualizam na próxima leitura.
      }
    },
    ouvir(ouvinte: (tipo: TipoMudanca) => void): () => void {
      ouvintes.add(ouvinte);
      return () => {
        ouvintes.delete(ouvinte);
      };
    },
    fechar() {
      canal?.close();
      ambiente.alvoEventos?.removeEventListener("storage", aoArmazenar);
      ouvintes.clear();
    },
  };
}

export type CanalCatalogo = ReturnType<typeof criarCanalCatalogo>;

function gerarId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function lerArmazenamento(): AmbienteCanal["armazenamento"] {
  try {
    return window.localStorage;
  } catch {
    return null; // localStorage bloqueado pelo navegador
  }
}

let canalDaPagina: CanalCatalogo | null = null;

/** Canal único da página, criado na primeira utilização. */
export function canalCatalogo(): CanalCatalogo {
  if (!canalDaPagina) {
    const temJanela = typeof window !== "undefined";
    canalDaPagina = criarCanalCatalogo({
      Canal: typeof BroadcastChannel === "function" ? BroadcastChannel : undefined,
      armazenamento: temJanela ? lerArmazenamento() : null,
      alvoEventos: temJanela ? window : null,
      gerarId,
    });
  }
  return canalDaPagina;
}

export function avisarMudancaCatalogo(tipo: TipoMudanca): void {
  canalCatalogo().avisar(tipo);
}
