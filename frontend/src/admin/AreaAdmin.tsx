import { useEffect } from "react";
import { Route, Routes } from "react-router-dom";
import { Carregando } from "../componentes/estado/EstadosDaTela";
import { TelaAlertas } from "./alertas/TelaAlertas";
import { TelaCategorias } from "./categorias/TelaCategorias";
import { TelaHistorico } from "./historico/TelaHistorico";
import { ProvedorSessao, useEstadoSessao } from "./ContextoSessao";
import { PainelAdmin } from "./PainelAdmin";
import { TelaProdutoEditar } from "./produtos/formulario/TelaProdutoEditar";
import { TelaProdutoNovo } from "./produtos/formulario/TelaProdutoNovo";
import { TelaLogin } from "./TelaLogin";
import { TelaRecuperarSenha } from "./TelaRecuperarSenha";
import { TelaRedefinirSenha } from "./TelaRedefinirSenha";

/** Raiz do painel em /dogmania-painel (RF-ADM-01). Recuperação de senha não exige sessão. */
export function AreaAdmin() {
  useEffect(() => {
    document.title = "Painel — Dogmania Pet Shop";
  }, []);
  return (
    <Routes>
      <Route path="recuperar-senha" element={<TelaRecuperarSenha />} />
      <Route path="redefinir-senha" element={<TelaRedefinirSenha />} />
      <Route path="*" element={<AreaProtegida />} />
    </Routes>
  );
}

function AreaProtegida() {
  const { estado, tentarDeNovo, entrou, perdeuAcesso, sair } = useEstadoSessao();
  switch (estado.tipo) {
    case "verificando":
      return <Carregando rotulo="Conferindo seu acesso…" />;
    case "indisponivel":
      return (
        <div className="estado estado--indisponivel" role="alert">
          <p className="estado__titulo">Não foi possível confirmar seu acesso agora.</p>
          <p className="estado__descricao">Isso não quer dizer que a senha esteja errada.</p>
          <button type="button" className="botao" onClick={tentarDeNovo}>
            Tentar novamente
          </button>
        </div>
      );
    case "anonimo":
      return <TelaLogin aviso={estado.aviso} aoEntrar={entrou} />;
    case "autenticado":
      return (
        <ProvedorSessao valor={{ sessao: estado.sessao, perdeuAcesso }}>
          <Routes>
            <Route path="categorias" element={<TelaCategorias />} />
            <Route path="produtos/novo" element={<TelaProdutoNovo />} />
            <Route path="produtos/:id/editar" element={<TelaProdutoEditar />} />
            <Route path="historico" element={<TelaHistorico />} />
            <Route path="alertas" element={<TelaAlertas />} />
            <Route path="*" element={<PainelAdmin sessao={estado.sessao} aoSair={sair} />} />
          </Routes>
        </ProvedorSessao>
      );
  }
}
