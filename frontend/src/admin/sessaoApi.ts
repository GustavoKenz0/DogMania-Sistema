/** Chamadas do acesso administrativo (F07), no formato do contrato v0. */
import { pedir } from "../api/cliente";
import type { components } from "../api/esquema";

export type SessaoAdmin = components["schemas"]["SessaoAdmin"];
export type Papel = SessaoAdmin["papel"];

export const ROTULO_PAPEL: Record<Papel, string> = {
  ADMIN: "Conta da loja",
  SUPER_ADMIN: "Dono",
};

export const SENHA_MIN = 12;
export const SENHA_MAX = 128;
const FORMATO_EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function emailValido(texto: string): boolean {
  return FORMATO_EMAIL.test(texto.trim());
}

export function obterSessao(sinal?: AbortSignal): Promise<SessaoAdmin> {
  return pedir<SessaoAdmin>("/api/admin/sessao", { sinal });
}

export function entrar(email: string, senha: string): Promise<SessaoAdmin> {
  return pedir<SessaoAdmin>("/api/admin/sessao", {
    metodo: "POST",
    corpo: { email: email.trim(), senha },
  });
}

export function sair(csrf: string): Promise<undefined> {
  return pedir<undefined>("/api/admin/sessao", { metodo: "DELETE", csrf });
}

export function pedirRecuperacao(email: string): Promise<undefined> {
  return pedir<undefined>("/api/admin/senha/recuperacao", {
    metodo: "POST",
    corpo: { email: email.trim() },
  });
}

export function redefinirSenha(token: string, novaSenha: string): Promise<undefined> {
  return pedir<undefined>("/api/admin/senha/redefinicao", {
    metodo: "POST",
    corpo: { token, nova_senha: novaSenha },
  });
}
