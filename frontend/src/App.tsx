import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AreaAdmin } from "./admin/AreaAdmin";
import { LayoutAdmin } from "./admin/LayoutAdmin";
import { PaginaCatalogo } from "./catalogo/PaginaCatalogo";
import { PaginaProduto } from "./catalogo/PaginaProduto";
import { Layout } from "./componentes/layout/Layout";
import { PaginaInicial } from "./home/PaginaInicial";
import { NaoEncontrada } from "./paginas/NaoEncontrada";
import { PoliticaPrivacidade } from "./paginas/PoliticaPrivacidade";

/**
 * Rotas diretas (F02/F17). Cada lote troca o seu marcador pela página real:
 * "/" → 1D · "/catalogo" e "/produto/:id" → 1B · "/dogmania-painel/*" → 1A e Lote 2 (RF-ADM-01).
 */
export function Rotas() {
  return (
    <Routes>
      {/* O painel tem moldura própria, sem o cabeçalho e o rodapé da loja (como no site anterior). */}
      <Route
        path="/dogmania-painel/*"
        element={
          <LayoutAdmin>
            <AreaAdmin />
          </LayoutAdmin>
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
