import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ErroApi } from "../api/cliente";
import { Icone } from "../componentes/icones/Icone";
import { Campo } from "./Campo";
import { emailValido, entrar } from "./sessaoApi";
import type { SessaoAdmin } from "./sessaoApi";

interface Props {
  aviso?: string;
  aoEntrar: (sessao: SessaoAdmin) => void;
}

interface Erros {
  email?: string;
  senha?: string;
}

function validar(email: string, senha: string): Erros {
  const erros: Erros = {};
  if (!email.trim()) erros.email = "Informe o e-mail.";
  else if (!emailValido(email)) erros.email = "Informe um e-mail válido.";
  if (!senha) erros.senha = "Informe a senha.";
  return erros;
}

function mensagemDoErro(erro: unknown): string {
  if (erro instanceof ErroApi && erro.tipo === "indisponivel") {
    return "Não foi possível falar com a loja agora. Isso não quer dizer que a senha esteja errada; tente de novo em instantes.";
  }
  if (erro instanceof ErroApi) return erro.message;
  return "Algo deu errado. Tente novamente.";
}

/** Login do painel (RF-ADM-01): e-mail e senha, com opção de mostrar a senha. */
export function TelaLogin({ aviso, aoEntrar }: Props) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [falha, setFalha] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (enviando) return;
    const encontrados = validar(email, senha);
    setErros(encontrados);
    setFalha(null);
    if (encontrados.email || encontrados.senha) return;
    setEnviando(true);
    try {
      aoEntrar(await entrar(email, senha));
    } catch (erro) {
      setFalha(mensagemDoErro(erro));
      setSenha("");
      setEnviando(false);
    }
  }

  return (
    <div className="acesso">
      {/* Lado azul do login do site anterior; texto de apoio, sem ações. */}
      <div className="acesso__lado">
        <p className="acesso__marca">
          Dogmania<span>.</span> <small>Pet Shop</small>
        </p>
        <div>
          <p className="acesso__chamada">
            Sua loja organizada.
            <br />
            Seu catálogo atualizado.
          </p>
          <p className="acesso__texto">
            Um espaço para cadastrar produtos, ajustar preços e cuidar do que
            aparece para seus clientes.
          </p>
        </div>
        <p className="acesso__rodape">
          Acesso exclusivo para a equipe Dogmania
        </p>
      </div>
      <section
        className="cartao-acesso cartao-acesso--login"
        aria-labelledby="titulo-login"
      >
        <span className="cartao-acesso__icone">
          <Icone nome="escudo" tamanho={28} />
        </span>
        <p className="sobretitulo">Painel da loja</p>
        <h1 id="titulo-login">Entrar no painel</h1>
        <p className="cartao-acesso__apoio">
          Entre com o e-mail e a senha fornecidos pela administração.
        </p>
        {aviso ? (
          <p className="aviso" role="status">
            {aviso}
          </p>
        ) : null}
        <form className="formulario" onSubmit={enviar} noValidate>
          <Campo
            rotulo="E-mail"
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            erro={erros.email}
          />
          <Campo
            rotulo="Senha"
            type={mostrarSenha ? "text" : "password"}
            name="senha"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            erro={erros.senha}
            acessorio={
              <button
                type="button"
                className="botao botao--secundario campo__mostrar"
                aria-pressed={mostrarSenha}
                onClick={() => setMostrarSenha((v) => !v)}
              >
                Mostrar senha
              </button>
            }
          />
          {falha ? (
            <p className="mensagem-erro" role="alert">
              {falha}
            </p>
          ) : null}
          <button
            type="submit"
            className="botao cartao-acesso__entrar"
            disabled={enviando}
          >
            {enviando ? "Entrando…" : "Entrar"}
          </button>
        </form>
        <p>
          <Link to="/dogmania-painel/recuperar-senha">Esqueci minha senha</Link>
        </p>
        <Link to="/" className="cartao-acesso__voltar">
          <Icone nome="anterior" tamanho={16} />
          Voltar para a loja
        </Link>
      </section>
    </div>
  );
}
