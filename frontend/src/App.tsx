import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { PaginaCatalogo } from "./catalogo/PaginaCatalogo";
import { PaginaProduto } from "./catalogo/PaginaProduto";
import { importarComRecarga } from "./admin/importarComRecarga";
import { Carregando, Falha } from "./componentes/estado/EstadosDaTela";
import { Layout } from "./componentes/layout/Layout";
import { PaginaInicial } from "./home/PaginaInicial";
import { NaoEncontrada } from "./paginas/NaoEncontrada";
import { PoliticaPrivacidade } from "./paginas/PoliticaPrivacidade";

/**
 * Rotas diretas (F02/F17). Cada lote troca o seu marcador pela página real:
 * "/" → 1D · "/catalogo" e "/produto/:id" → 1B · "/dogmania-painel/*" → 1A e Lote 2 (RF-ADM-01).
 */
/** sessionStorage pode estar bloqueado; o objeto que lança faz importarComRecarga não recarregar. */
function sessaoDoNavegador(): Storage {
  try {
    return window.sessionStorage;
  } catch {
    return new Proxy({} as Storage, {
      get() {
        throw new Error("sessionStorage indisponível");
      },
    });
  }
}

function PainelIndisponivel() {
  return (
    <main className="container">
      <Falha
        mensagem="Não foi possível abrir o painel. Confira a conexão e tente de novo."
        onTentarNovamente={() => window.location.reload()}
      />
    </main>
  );
}

/**
 * O painel vem num pacote de JS à parte (RNF-05): visitantes da loja não baixam o código da
 * administração. No celular, o JS da loja caiu de 125 para 103 kB (gzip).
 */
const SitePainel = lazy(() =>
  importarComRecarga(() => import("./admin/SitePainel"), {
    armazenamento: sessaoDoNavegador(),
    recarregar: () => window.location.reload(),
    reserva: PainelIndisponivel,
  }),
);

export function Rotas() {
  return (
    <Routes>
      {/* O painel tem moldura própria, sem o cabeçalho e o rodapé da loja (como no site anterior). */}
      <Route
        path="/dogmania-painel/*"
        element={
          <Suspense fallback={<Carregando rotulo="Abrindo o painel…" />}>
            <SitePainel />
          </Suspense>
        }
      />
      <Route path="*" element={<SitePublico />} />
    </Routes>
  );
}

function SitePublico() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<PaginaInicial />} />
        <Route path="/catalogo" element={<PaginaCatalogo />} />
        <Route path="/produto/:id" element={<PaginaProduto />} />
        <Route path="/politica-de-privacidade" element={<PoliticaPrivacidade />} />
        <Route
          path="/admin/*"
          element={<Navigate to="/dogmania-painel" replace />}
        />
        <Route path="*" element={<NaoEncontrada />} />
      </Routes>
    </Layout>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Rotas />
    </BrowserRouter>
  );
}
