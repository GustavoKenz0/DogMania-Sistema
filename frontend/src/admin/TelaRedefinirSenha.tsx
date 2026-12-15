import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ErroApi } from "../api/cliente";
import { Campo } from "./Campo";
import { SENHA_MAX, SENHA_MIN, redefinirSenha } from "./sessaoApi";

interface Erros {
  senha?: string;
  confirmacao?: string;
}

function tokenDoFragmento(fragmento: string): string | null {
  const valor = new URLSearchParams(fragmento.replace(/^#/, "")).get("token");
  return valor && /^[A-Za-z0-9_-]+$/.test(valor) ? valor : null;
}

function validar(senha: string, confirmacao: string): Erros {
  const erros: Erros = {};
  if (senha.trim().length === 0 || senha.length < SENHA_MIN || senha.length > SENHA_MAX) {
    erros.senha = `A senha precisa ter de ${SENHA_MIN} a ${SENHA_MAX} caracteres.`;
  }
  if (confirmacao !== senha) erros.confirmacao = "As senhas não são iguais.";
  return erros;
}

const LINK_NOVO = (
  <Link to="/dogmania-painel/recuperar-senha" className="botao botao--secundario">
    Pedir um novo link
  </Link>
);

/** Nova senha pelo link do e-mail. O token vem no fragmento (#) e sai do endereço na hora. */
export function TelaRedefinirSenha() {
  const local = useLocation();
  const navegar = useNavigate();
  const [token] = useState(() => tokenDoFragmento(local.hash));
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erros, setErros] = useState<Erros>({});
  const [falha, setFalha] = useState<{ mensagem: string; linkInvalido: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [concluido, setConcluido] = useState(false);

  useEffect(() => {
    if (local.hash) navegar(local.pathname, { replace: true });
  }, [local.hash, local.pathname, navegar]);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (enviando || !token) return;
    const encontrados = validar(senha, confirmacao);
    setErros(encontrados);
    setFalha(null);
    if (encontrados.senha || encontrados.confirmacao) return;
    setEnviando(true);
    try {
      await redefinirSenha(token, senha);
      setConcluido(true);
    } catch (erro) {
      if (erro instanceof ErroApi && erro.tipo === "dados_invalidos") {
        setErros({ senha: erro.campos[0]?.mensagem ?? erro.message });
      } else if (erro instanceof ErroApi && erro.tipo !== "indisponivel") {
        setFalha({ mensagem: erro.message, linkInvalido: erro.codigo === "link_invalido" });
      } else {
        setFalha({
          mensagem: "Não foi possível falar com a loja agora. Tente de novo em instantes.",
          linkInvalido: false,
        });
      }
    } finally {
      setEnviando(false);
    }
  }

  let conteudo;
  if (!token) {
    conteudo = (
      <>
        <p>O link está incompleto. Abra o link do e-mail de novo ou peça outro.</p>
        {LINK_NOVO}
      </>
    );
  } else if (concluido) {
    conteudo = (
      <>
        <p className="aviso aviso--sucesso" role="status">
          Senha alterada. As sessões abertas com a senha antiga foram encerradas.
        </p>
        <Link to="/dogmania-painel" className="botao">
          Entrar no painel
        </Link>
      </>
    );
  } else {
    conteudo = (
      <form className="formulario" onSubmit={enviar} noValidate>
        <Campo
          rotulo="Nova senha"
          type="password"
          name="nova-senha"
          autoComplete="new-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
        />
        <Campo
          rotulo="Repita a nova senha"
          type="password"
          name="confirmacao"
          autoComplete="new-password"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          erro={erros.confirmacao}
        />
        <p className="campo__ajuda">Use de {SENHA_MIN} a {SENHA_MAX} caracteres.</p>
        {falha ? (
          <div className="mensagem-erro" role="alert">
            <p>{falha.mensagem}</p>
            {falha.linkInvalido ? LINK_NOVO : null}
          </div>
        ) : null}
        <button type="submit" className="botao" disabled={enviando}>
          {enviando ? "Salvando…" : "Salvar nova senha"}
        </button>
      </form>
    );
  }

  return (
    <section className="cartao-acesso" aria-labelledby="titulo-redefinir">
      <h1 id="titulo-redefinir">Criar nova senha</h1>
      {conteudo}
    </section>
  );
}
