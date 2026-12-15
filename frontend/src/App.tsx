import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AreaAdmin } from "./admin/AreaAdmin";
import { Layout } from "./componentes/layout/Layout";
import { EmConstrucao } from "./paginas/EmConstrucao";
import { NaoEncontrada } from "./paginas/NaoEncontrada";

/**
 * Rotas diretas (F02/F17). Cada lote troca o seu marcador pela página real:
 * "/" → 1D · "/catalogo" e "/produto/:id" → 1B · "/dogmania-painel/*" → 1A e Lote 2 (RF-ADM-01).
 */
export function Rotas() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<EmConstrucao titulo="Dogmania Pet Shop" lote="Lote 1D" />} />
        <Route path="/catalogo" element={<EmConstrucao titulo="Catálogo" lote="Lote 1B" />} />
        <Route path="/produto/:id" element={<EmConstrucao titulo="Produto" lote="Lote 1B" />} />
        <Route path="/dogmania-painel/*" element={<AreaAdmin />} />
        <Route path="/admin/*" element={<Navigate to="/dogmania-painel" replace />} />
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
