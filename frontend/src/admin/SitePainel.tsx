import { AreaAdmin } from "./AreaAdmin";
import { LayoutAdmin } from "./LayoutAdmin";

/** O painel inteiro, num pacote de JS separado: o visitante da loja não baixa o código da administração. */
export default function SitePainel() {
  return (
    <LayoutAdmin>
      <AreaAdmin />
    </LayoutAdmin>
  );
}
