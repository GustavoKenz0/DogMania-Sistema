import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ErroApi } from "../api/cliente";
import { Campo } from "./Campo";
import { emailValido, pedirRecuperacao } from "./sessaoApi";

/** Pedido do link de recuperação (ADR-003 2.4): a confirmação é igual exista ou não a conta. */
export function TelaRecuperarSenha() {
  const [email, setEmail] = useState("");
  const [erroCampo, setErroCampo] = useState<string | undefined>();
  const [falha, setFalha] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (enviando) return;
    const problema = !email.trim()
      ? "Informe o e-mail."
      : emailValido(email)
        ? undefined
        : "Informe um e-mail válido.";
    setErroCampo(problema);
    setFalha(null);
    if (problema) return;
    setEnviando(true);
    try {
      await pedirRecuperacao(email);
      setEnviado(true);
    } catch (erro) {
      setFalha(
        erro instanceof ErroApi && erro.tipo !== "indisponivel"
          ? erro.message
          : "Não foi possível falar com a loja agora. Tente de novo em instantes.",
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="cartao-acesso" aria-labelledby="titulo-recuperar">
      <h1 id="titulo-recuperar">Recuperar a senha</h1>
      {enviado ? (
        <p className="aviso aviso--sucesso" role="status">
          Se este e-mail tiver acesso ao painel, enviamos um link válido por 30 minutos. Confira
          também a caixa de spam.
        </p>
      ) : (
        <form className="formulario" onSubmit={enviar} noValidate>
          <p>Informe o e-mail da conta. Vamos enviar um link para criar uma nova senha.</p>
          <Campo
            rotulo="E-mail"
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            erro={erroCampo}
          />
          {falha ? (
            <p className="mensagem-erro" role="alert">
              {falha}
            </p>
          ) : null}
          <button type="submit" className="botao" disabled={enviando}>
            {enviando ? "Enviando…" : "Enviar link"}
          </button>
        </form>
      )}
      <p>
        <Link to="/dogmania-painel">Voltar para o login</Link>
      </p>
    </section>
  );
}
